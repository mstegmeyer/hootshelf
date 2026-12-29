import { isDeepStrictEqual } from "node:util";
import { fold } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { apiRoot } from "../../api-keys/limits.ts";
import { BookFields } from "../../books/routes.ts";
import { type Api, Refusal, unwrap } from "../api.ts";
import { genreId, withIsbn } from "../books.ts";
import { bookId, isbn13Of } from "../inputs.ts";
import { genreName, knownLine, outside, seriesLine } from "../shapes.ts";
import { asks, defineTool } from "../tool.ts";
import {
  assertReadable,
  isoTime,
  noRedirect,
  pathNote,
  redirectNote,
} from "./files.ts";

type Book = InferResponseType<Api["books"][":id"]["$get"], 200>;

const readBook = (api: Api, id: string) =>
  unwrap(api.books[":id"].$get({ param: { id } }));

const nameOf = ({ id, title }: Book) => ({ id, title });

const detailsOf = (book: Book) => ({
  title: book.title,
  subtitle: book.subtitle,
  authors: book.authors,
  sortAs: book.sortAs,
  narrators: book.narrators,
  publishedYear: book.publishedYear,
  pageCount: book.pageCount,
  language: book.language,
  genre: book.genre ? genreName(book.genre) : null,
  series: book.series ? seriesLine(book.series) : null,
  isbns: book.isbns,
});

/** What an edit changed, also beyond what was asked, so that it can be undone. */
function changesOf(before: Book, after: Book) {
  const now = detailsOf(after);
  const changed: Record<string, { before: unknown; after: unknown }> = {};
  for (const [field, old] of Object.entries(detailsOf(before))) {
    const value = now[field as keyof typeof now];
    if (!isDeepStrictEqual(old, value)) {
      changed[field] = { before: old, after: value };
    }
  }
  if (before.description === after.description) return { changed };
  changed.description = {
    before: before.description && "in outsideText",
    after: after.description && "as given",
  };
  return { changed, outsideText: outside(before.description) };
}

/** The book's ISBNs after the edit; undefined when they stay as they are. */
async function editedIsbns(
  api: Api,
  { id, isbns }: Book,
  added: string[],
  removed: string[],
) {
  const adding = added.map(isbn13Of);
  const removing = removed.map(isbn13Of);
  if (adding.some((isbn) => removing.includes(isbn))) {
    throw new Refusal(
      "validation_failed",
      "Nothing was changed: the same ISBN is in addIsbns and in removeIsbns",
    );
  }
  if (removing.some((isbn) => !isbns.includes(isbn))) {
    throw new Refusal(
      "unknown_isbn",
      "Nothing was changed: the book does not have an ISBN of removeIsbns. isbns names the ones it has",
      { isbns },
    );
  }
  const missing = adding.filter((isbn) => !isbns.includes(isbn));
  for (const isbn of missing) {
    const other = await withIsbn(api, isbn);
    if (other && other.book.id !== id) {
      throw new Refusal(
        "isbn_taken",
        `Nothing was changed: ${isbn} is the ISBN of another book (in book). Ask the person which of the two it belongs to`,
        { book: knownLine(other) },
      );
    }
  }
  if (!missing.length && !removing.length) return undefined;
  return [...isbns.filter((isbn) => !removing.includes(isbn)), ...missing];
}

type SeriesInput = { name: string; position?: number | null };

/** A book that moves to another series does not take its old position along. */
const seriesFields = (series: SeriesInput | null, current: Book["series"]) =>
  series === null
    ? { seriesId: null }
    : {
        seriesName: series.name,
        seriesPosition:
          series.position === undefined &&
          fold(series.name) !== fold(current?.name ?? "")
            ? null
            : series.position,
      };

async function isNewSeries(api: Api, name: string) {
  const { items } = await unwrap(api.series.$get());
  return !items.some((series) => fold(series.name) === fold(name));
}

const { shape } = BookFields;

export const editBook = defineTool({
  name: "edit_book",
  description:
    "Changes details of a book Hootshelf has, at once and for the whole household. Give only what is to change: everything left out stays, and null (or an empty list) clears a detail. The answer names the old and the new value of all that changed, so tell the person, and put it back with another call if it was wrong. A new title or new authors are also written into the book's EPUB, and its files may be renamed. For a printed copy, a loan or a file use add_to_book, for the cover set_cover, for the person's rating or note set_reading_status. When it is refused, nothing was changed.",
  input: z
    .strictObject({
      bookId,
      title: shape.title.optional(),
      subtitle: shape.subtitle,
      authors: shape.authors.describe("All authors, the first one first"),
      sortAs: z
        .string()
        .trim()
        .max(200)
        .optional()
        .describe(
          "How the book sorts by author, as in Eco, Umberto. New authors set it anew, by a guess, unless it is given; empty for the guess",
        ),
      narrators: shape.narrators.describe("All narrators of the audiobook"),
      description: shape.description,
      publishedYear: shape.publishedYear,
      pageCount: shape.pageCount.describe(
        "Not below a page that someone has logged",
      ),
      language: shape.language.describe("A code such as en or de"),
      genre: z
        .string()
        .trim()
        .min(1)
        .nullable()
        .optional()
        .describe("A genre's name; an unknown one is refused with the known"),
      series: z
        .strictObject({
          name: shape.seriesName.unwrap(),
          position: shape.seriesPosition.describe(
            "The book's number in it, such as 2 or 1.5",
          ),
        })
        .nullable()
        .optional()
        .describe(
          "The series it belongs to, matched ignoring case and accents. One the library lacks is created: check the spelling against the books you know first",
        ),
      addIsbns: z
        .array(z.string())
        .min(1)
        .max(20)
        .optional()
        .describe("ISBNs (10 or 13 digits) to store besides the present ones"),
      removeIsbns: z
        .array(z.string())
        .min(1)
        .max(20)
        .optional()
        .describe("Wrong ISBNs to take off the book"),
    })
    .refine(
      ({ bookId, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      "Give at least one detail to change",
    ),
  writes: true,
  destructive: true,
  async run({ api }, { bookId, ...input }) {
    const { genre, series, addIsbns = [], removeIsbns = [], ...plain } = input;
    const before = await readBook(api, bookId);
    const isbns = await editedIsbns(api, before, addIsbns, removeIsbns);
    const genreField =
      genre === undefined
        ? {}
        : { genreId: genre === null ? null : await genreId(api, genre) };
    const newSeries = series ? await isNewSeries(api, series.name) : false;
    const after = await unwrap(
      api.books[":id"].$patch({
        param: { id: bookId },
        json: {
          ...plain,
          ...genreField,
          ...(series === undefined ? {} : seriesFields(series, before.series)),
          isbns,
        },
      }),
    );
    const changes = changesOf(before, after);
    return {
      book: nameOf(after),
      ...changes,
      newSeries: newSeries || undefined,
      message: Object.keys(changes.changed).length
        ? undefined
        : "The book has these details already, so nothing changed",
    };
  },
});

/** Prints no answer but an error: it would hold the book's description. */
const coverScript = (pass: string, address: string) => `f='PATH_TO_FILE'
${assertReadable}
answer=$(curl -sS --fail-with-body ${noRedirect} -X PUT -H "Authorization: Bearer ${pass}" \\
  -F "file=@-;filename=cover" "${address}" < "$f") || { echo "$answer" >&2; exit 1; }
echo "The cover is set"`;

const coverNext = [
  "Run script with sh; it needs curl 7.76 or newer.",
  pathNote,
  "The file is one image of up to 10 MB, such as a JPEG or PNG.",
  redirectNote,
  "If curl reports 401, call set_cover again for a new pass.",
].join(" ");

async function takeCatalogueCover(api: Api, book: Book) {
  if (!book.isbns.length) {
    throw new Refusal(
      "cover_not_found",
      "Nothing was changed: the book has no ISBN to look a cover up by. Add it with edit_book first, or send an image with from: file",
    );
  }
  await unwrap(api.books[":id"].cover.lookup.$post({ param: { id: book.id } }));
  return { done: true, book: nameOf(book) };
}

export const setCover = defineTool({
  name: "set_cover",
  description: `Gives a book a cover, also in its EPUB. With from: catalogue it takes the one the book catalogues have for the book's ISBN. With from: file it answers a pass for one hour and a script for curl that sends an image; nothing changes until that has run. Sending needs a terminal that can run commands; in a chat app without one, tell the person to use the web app. When the answer is done: false, nothing was changed; do what it says.`,
  input: z.strictObject({
    bookId,
    from: z
      .enum(["file", "catalogue"])
      .describe("file: an image on the computer; catalogue: by the ISBN"),
    replace: z
      .boolean()
      .optional()
      .describe(
        "Only after a question: the person agrees to lose the present cover",
      ),
  }),
  writes: true,
  destructive: true,
  async run({ api, address, issuePass }, { bookId, from, replace }) {
    const book = await readBook(api, bookId);
    if (book.coverUrl && !replace) {
      return asks(
        "has_cover",
        "The book has a cover already. A new one replaces it for good, also in its EPUB, and the old picture cannot be brought back. Nothing was changed. Ask the person, and only if they agree call again with replace: true",
      );
    }
    if (from === "catalogue") return takeCatalogueCover(api, book);
    const { secret, expiresAt } = issuePass({ cover: book.id });
    const url = `${address}${apiRoot}/books/${book.id}/cover`;
    return {
      address: url,
      pass: secret,
      expiresAt: isoTime(expiresAt),
      script: coverScript(secret, url),
      next: coverNext,
    };
  },
});
