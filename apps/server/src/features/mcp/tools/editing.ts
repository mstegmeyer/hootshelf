import { isDeepStrictEqual } from "node:util";
import { fold } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { apiRoot } from "../../api-keys/limits.ts";
import { BookFields } from "../../books/routes.ts";
import { type Api, Refusal, unwrap } from "../api.ts";
import { genreId, noIsbn, withIsbn } from "../books.ts";
import { bookId, isbn13Of } from "../inputs.ts";
import { genreName, knownLine, outside } from "../shapes.ts";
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

/** The details as `edit_book` takes them, so that an old one can be sent back. */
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
  series: book.series && {
    name: book.series.name,
    position: book.series.position,
  },
  isbns: book.isbns,
});

/** What an edit of the `sent` fields changed. */
function changesOf(before: Book, after: Book, sent: Set<string>) {
  const now = detailsOf(after);
  const changed: Record<string, { before: unknown; after: unknown }> = {};
  for (const [field, old] of Object.entries(detailsOf(before))) {
    const value = now[field as keyof typeof now];
    if (sent.has(field) && !isDeepStrictEqual(old, value)) {
      changed[field] = { before: old, after: value };
    }
  }
  if (!sent.has("description") || before.description === after.description) {
    return { changed };
  }
  changed.description = {
    before: before.description && "in outsideText",
    after: after.description && "as given",
  };
  return { changed, outsideText: outside(before.description) };
}

/**
 * The book after `change`. The API stores a change before it writes it into the
 * EPUB: when only that fails, the change `stands` and has to be told of.
 */
async function changedBook(
  api: Api,
  id: string,
  change: Promise<Book>,
  stands: (now: Book) => boolean,
) {
  try {
    return { book: await change };
  } catch (error) {
    // A rule or a catalogue that refuses has a code of its own.
    if (!(error instanceof Refusal) || error.code !== "internal") throw error;
    const book = await readBook(api, id);
    if (!stands(book)) throw error;
    return {
      book,
      problem:
        "The change is stored, but the server could not write it into the book's EPUB. Tell the person; the server's log says why",
    };
  }
}

/** Refuses an ISBN that is another book's, and names that book. */
async function assertFree(api: Api, id: string, isbns: string[]) {
  for (const isbn of isbns) {
    const other = await withIsbn(api, isbn);
    if (other && other.book.id !== id) {
      throw new Refusal(
        "isbn_taken",
        `Nothing was changed: ${isbn} is the ISBN of another book (in book). Ask the person which of the two it belongs to`,
        { book: knownLine(other) },
      );
    }
  }
}

/** The book's ISBNs after the edit; undefined when they stay as they are. */
function editedIsbns({ isbns }: Book, adding: string[], removing: string[]) {
  if (removing.some((isbn) => !isbns.includes(isbn))) {
    throw new Refusal(
      "unknown_isbn",
      "Nothing was changed: the book does not have an ISBN of removeIsbns. isbns names the ones it has",
      { isbns },
    );
  }
  const missing = adding.filter((isbn) => !isbns.includes(isbn));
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
      language: shape.language.describe(
        "A code such as en or de. The stored one may come from the book's file: do not change it by a guess from the title",
      ),
      genre: z
        .string()
        .trim()
        .min(1)
        .nullable()
        .optional()
        .describe("A genre's name, from list_genres"),
      series: z
        .strictObject({
          name: shape.seriesName.unwrap(),
          position: shape.seriesPosition.describe(
            "The book's number in it, such as 2 or 1.5; null takes it away. Left out, a book that stays in its series keeps its number",
          ),
        })
        .nullable()
        .optional()
        .describe(
          "The series it belongs to, matched ignoring case and accents. One the library lacks is created, and only the person can delete it, in the web app: check list_series first",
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
    const adding = addIsbns.map(isbn13Of);
    const removing = removeIsbns.map(isbn13Of);
    if (adding.some((isbn) => removing.includes(isbn))) {
      throw new Refusal(
        "validation_failed",
        "Nothing was changed: the same ISBN is in addIsbns and in removeIsbns",
      );
    }
    await assertFree(api, bookId, adding);
    const genreField =
      genre === undefined
        ? {}
        : { genreId: genre === null ? null : await genreId(api, genre) };
    const newSeries = series ? await isNewSeries(api, series.name) : false;
    const sent = new Set(Object.keys(input));
    if (sent.has("authors")) sent.add("sortAs");
    if (adding.length || removing.length) sent.add("isbns");

    // Read last: the list of ISBNs is stored as a whole, and one added since
    // the reading would be lost.
    const before = await readBook(api, bookId);
    const { book, problem } = await changedBook(
      api,
      bookId,
      unwrap(
        api.books[":id"].$patch({
          param: { id: bookId },
          json: {
            ...plain,
            ...genreField,
            ...(series === undefined
              ? {}
              : seriesFields(series, before.series)),
            isbns: editedIsbns(before, adding, removing),
          },
        }),
      ),
      (now) => Object.keys(changesOf(before, now, sent).changed).length > 0,
    );
    const changes = changesOf(before, book, sent);
    return {
      book: nameOf(book),
      ...changes,
      newSeries: newSeries || undefined,
      message:
        problem ??
        (Object.keys(changes.changed).length
          ? undefined
          : "The book has these details already, so nothing changed"),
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
  "Run script with sh, once and right away: it replaces whatever cover the book has by then. It needs curl 7.76 or newer.",
  pathNote,
  "The file is one image of up to 10 MB, such as a JPEG or PNG.",
  redirectNote,
  "If curl reports 401, call set_cover again for a new pass. After error 500 the cover may be stored all the same: ask the person to look at the book.",
].join(" ");

async function takeCatalogueCover(api: Api, before: Book, url?: string) {
  const { cover } = api.books[":id"];
  const param = { id: before.id };
  const { problem } = await changedBook(
    api,
    before.id,
    url
      ? unwrap(cover.choose.$post({ param, json: { url } }))
      : unwrap(cover.lookup.$post({ param })),
    (now) => now.coverUrl !== before.coverUrl,
  );
  return { done: true, book: nameOf(before), message: problem };
}

export const setCover = defineTool({
  name: "set_cover",
  description: `Gives a book a cover, also in its EPUB. With from: catalogue it takes the cover at url, which look_up_covers shows, or without url the first one the book catalogues have for the book's ISBN. With from: file it answers a pass for one hour and a script for curl that sends an image; nothing changes until that has run. Sending needs a terminal that can run commands; in a chat app without one, tell the person to use the web app. When the answer is done: false, nothing was changed; do what it says.`,
  input: z
    .strictObject({
      bookId,
      from: z
        .enum(["file", "catalogue"])
        .describe(
          "file: an image on the computer; catalogue: one of the book catalogues'",
        ),
      url: z
        .url()
        .max(2000)
        .optional()
        .describe(
          "With from: catalogue, the url of the chosen cover as look_up_covers answers it",
        ),
      replace: z
        .boolean()
        .optional()
        .describe(
          "Only after a question: the person agrees to lose the present cover",
        ),
    })
    .refine(
      ({ from, url }) => from === "catalogue" || !url,
      "url goes only with from: catalogue",
    ),
  writes: true,
  destructive: true,
  async run({ api, address, issuePass }, { bookId, from, url, replace }) {
    const book = await readBook(api, bookId);
    if (from === "catalogue" && !url && !book.isbns.length) throw noIsbn();
    if (book.coverUrl && !replace) {
      return asks(
        "has_cover",
        "The book has a cover already. A new one replaces it for good, also in its EPUB, and the old picture cannot be brought back. Nothing was changed. Ask the person, and only if they agree call again with replace: true",
      );
    }
    if (from === "catalogue") return takeCatalogueCover(api, book, url);
    const { secret, expiresAt } = issuePass({ cover: book.id });
    const target = `${address}${apiRoot}/books/${book.id}/cover`;
    return {
      address: target,
      pass: secret,
      expiresAt: isoTime(expiresAt),
      script: coverScript(secret, target),
      next: coverNext,
    };
  },
});
