import { clock, fold, normalizeIsbn } from "@hootshelf/core";
import { builtInGenreNamesOf } from "@hootshelf/locales/built-in-genres";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { libraryFilters } from "../../books/routes.ts";
import { type Api, Refusal, unwrap } from "../api.ts";
import {
  bookLine,
  genreName,
  knownLine,
  outside,
  placeName,
  readingShape,
} from "../shapes.ts";
import { defineTool } from "../tool.ts";

async function genreId(api: Api, name: string) {
  const { items } = await unwrap(api.genres.$get());
  const wanted = fold(name);
  const found = items.find((genre) =>
    [genre.name ?? builtInGenreNamesOf(genre.key ?? ""), genre.key ?? []]
      .flat()
      .some((known) => fold(known) === wanted),
  );
  if (found) return found.id;
  throw new Refusal("unknown_genre", `No genre is named "${name}"`, {
    genres: items.map(genreName),
  });
}

export const searchLibrary = defineTool({
  name: "search_library",
  description:
    "Finds books in the household's library, a page at a time. Without any argument it lists every book. A search by text alone also names, under notInLibrary, books that are known but not owned (borrowed, wanted or read), and suggests close books when nothing matches.",
  input: z.object({
    text: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "A piece of one title, one author's or narrator's name or one series name, as written, or an ISBN. Case and accents do not matter, subtitles are not searched. Words from different fields together find nothing: search by the title alone.",
      ),
    locationId: z
      .union([z.uuid(), z.literal("none")])
      .optional()
      .describe(
        "Only books with a printed copy in this place or a place inside it; ids come from list_locations. none: books with a printed copy that is in no place",
      ),
    genre: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("A genre's name, or none for books without a genre"),
    status: libraryFilters.reading.describe(
      "The person's own reading status: want (to read), reading, read, abandoned, or none",
    ),
    format: libraryFilters.format.describe(
      "print: has a printed copy; ebook: has an EPUB or PDF file; audiobook: has an audiobook file",
    ),
    availability: libraryFilters.availability.describe(
      "lent: every printed copy is lent out to someone; shelf: all other books",
    ),
    sort: z
      .enum(["added", "title", "author"])
      .optional()
      .describe("added (newest first, the default), title or author"),
    cursor: z
      .string()
      .optional()
      .describe(
        "nextCursor of the previous answer, with the same other arguments, for the next page",
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(20)
      .describe("How many books a page holds"),
  }),
  writes: false,
  async run({ api }, { text, genre, status, limit, ...rest }) {
    const { locationId, format, availability, sort, cursor } = rest;
    const page = await unwrap(
      api.books.$get({
        query: {
          q: text,
          genre: genre && genre !== "none" ? await genreId(api, genre) : genre,
          reading: status,
          locationId,
          format,
          availability,
          sort,
          cursor,
          limit: String(limit),
        },
      }),
    );
    const textAlone = ![
      genre,
      status,
      locationId,
      format,
      availability,
      cursor,
    ].some(Boolean);
    // Neither of the two routes below knows the other filters.
    const notInLibrary =
      text && textAlone
        ? (await unwrap(api.books.known.$get({ query: { q: text } }))).items
            .filter((item) => !item.inLibrary)
            .map(knownLine)
        : [];
    const suggestions =
      text && textAlone && page.total === 0 && notInLibrary.length === 0
        ? (await unwrap(api.books.suggestions.$get({ query: { q: text } })))
            .items
        : [];
    return {
      books: page.items.map(bookLine),
      total: page.total,
      nextCursor: page.nextCursor,
      notInLibrary,
      suggestions: suggestions.length ? suggestions.map(bookLine) : undefined,
    };
  },
});

export const getBook = defineTool({
  name: "get_book",
  description:
    "Everything about one book: details, printed copies with their place and who has them, files, whom it is borrowed from, and the person's own reading. Also answers for a book the household does not own. What it does not have is left out.",
  input: z.object({
    bookId: z.uuid().describe("The book's id, from search_library"),
  }),
  writes: false,
  async run({ api }, { bookId }) {
    const param = { id: bookId };
    const book = await unwrap(api.books[":id"].$get({ param }));
    const reading = await unwrap(
      api.reading.books[":bookId"].$get({ param: { bookId } }),
    );
    const [borrowed] = (
      await unwrap(api.loans.borrowed.$get({ query: { bookId } }))
    ).items;
    const { series } = book;
    return {
      id: book.id,
      title: book.title,
      subtitle: book.subtitle ?? undefined,
      authors: book.authors,
      narrators: book.narrators.length ? book.narrators : undefined,
      series: series
        ? { name: series.name, position: series.position ?? undefined }
        : undefined,
      genre: book.genre ? genreName(book.genre) : undefined,
      publishedYear: book.publishedYear ?? undefined,
      language: book.language ?? undefined,
      pages: book.pageCount ?? undefined,
      length: book.duration ? clock(book.duration) : undefined,
      isbns: book.isbns.length ? book.isbns : undefined,
      inLibrary: book.copies.length + book.files.length > 0,
      copies: book.copies.map((copy) => ({
        id: copy.id,
        format: copy.format ?? undefined,
        place: copy.location ? placeName(copy.location.path) : undefined,
        note: copy.note ?? undefined,
        lentTo: copy.loan?.contactName,
        lentSince: copy.loan?.startedOn,
      })),
      files: book.files.map((file) => ({
        id: file.id,
        format: file.format,
        missing: file.missing || undefined,
      })),
      borrowedFrom: borrowed
        ? {
            name: borrowed.contact.name,
            since: borrowed.startedOn,
            dueOn: borrowed.dueOn ?? undefined,
          }
        : undefined,
      reading: readingShape(reading),
      outsideText: outside(book.description),
    };
  },
});

export const lookUpBook = defineTool({
  name: "look_up_book",
  description:
    "Asks the book catalogues about a book, by ISBN or by title and author; give exactly one of the two. It changes nothing. Under known, each result names the books Hootshelf already has that may be the same one.",
  input: z
    .object({
      isbn: z.string().optional().describe("ISBN-10 or ISBN-13"),
      text: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe("Title, author or both"),
    })
    .refine((input) => (input.isbn === undefined) !== !input.text, {
      message: "Give either isbn or text",
    }),
  writes: false,
  async run({ api }, { isbn, text = "" }) {
    let found: InferResponseType<
      Api["metadata"]["search"]["$get"],
      200
    >["items"];
    if (isbn === undefined) {
      const query = { q: text };
      found = (await unwrap(api.metadata.search.$get({ query }))).items;
    } else {
      // It goes into the path, so nothing but an ISBN may.
      const isbn13 = normalizeIsbn(isbn);
      if (!isbn13) throw new Refusal("invalid_isbn", "Not a valid ISBN");
      const param = { isbn: isbn13 };
      found = [await unwrap(api.metadata.isbn[":isbn"].$get({ param }))];
    }
    return {
      results: found.map((result) => ({
        isbn: result.isbn13 ?? undefined,
        title: result.title,
        subtitle: result.subtitle ?? undefined,
        authors: result.authors,
        publishedYear: result.publishedYear ?? undefined,
        publisher: result.publisher ?? undefined,
        pageCount: result.pageCount ?? undefined,
        language: result.language ?? undefined,
        known: result.matches.map((match) =>
          knownLine({
            ...match,
            match: match.reason,
            inLibrary: match.copies.length + match.files.length > 0,
          }),
        ),
        outsideText: outside(result.description, 500),
      })),
    };
  },
});
