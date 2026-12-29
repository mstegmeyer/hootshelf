import { clock } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { cut } from "../../books/limits.ts";
import { libraryFilters } from "../../books/routes.ts";
import { type Api, unwrap } from "../api.ts";
import { genreId } from "../books.ts";
import { bookId, isbn13Of, paging, uploadId } from "../inputs.ts";
import {
  bookLine,
  borrowedFrom,
  copyLine,
  cutWords,
  genreName,
  isOwned,
  knownLine,
  outside,
  readingShape,
  seriesLine,
} from "../shapes.ts";
import { defineTool } from "../tool.ts";
import {
  type Contents,
  contentsOf,
  fileCandidate,
  formatOf,
  protectedNote,
} from "../uploads.ts";

export const searchLibrary = defineTool({
  name: "search_library",
  description:
    "Finds books in the household's library, a page at a time. Without any argument it lists every book. A search by text alone also names, under notInLibrary, books that are known but not owned (borrowed, wanted or read), and suggests close books when nothing matches.",
  input: z.strictObject({
    text: z
      .string()
      .trim()
      .min(1)
      .max(200)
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
      .describe(
        "A genre's name, from list_genres, or none for books without a genre",
      ),
    status: libraryFilters.reading.describe(
      "The person's own reading status: want (to read), reading, read, abandoned, or none",
    ),
    format: libraryFilters.format.describe(
      "print: has a printed copy; ebook: has an EPUB or PDF file; audiobook: has an audiobook file",
    ),
    availability: libraryFilters.availability.describe(
      "lent: every printed copy is lent out to someone; shelf: all other books",
    ),
    missing: libraryFilters.missing.describe(
      "cover: only books without a cover; isbn: only books without an ISBN",
    ),
    sort: z
      .enum(["added", "title", "author"])
      .optional()
      .describe("added (newest first, the default), title or author"),
    ...paging("books"),
  }),
  writes: false,
  async run({ api }, { text, genre, status, limit, ...rest }) {
    const { locationId, format, availability, missing, sort, cursor } = rest;
    const page = await unwrap(
      api.books.$get({
        query: {
          q: text,
          genre: genre && genre !== "none" ? await genreId(api, genre) : genre,
          reading: status,
          locationId,
          format,
          availability,
          missing,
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
      missing,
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
  input: z.strictObject({
    bookId,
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
      series: series ? seriesLine(series) : undefined,
      genre: book.genre ? genreName(book.genre) : undefined,
      publishedYear: book.publishedYear ?? undefined,
      language: book.language ?? undefined,
      pageCount: book.pageCount ?? undefined,
      length: book.duration ? clock(book.duration) : undefined,
      isbns: book.isbns.length ? book.isbns : undefined,
      inLibrary: isOwned(book),
      copies: book.copies.map((copy) => ({
        ...copyLine(copy),
        lentTo: copy.loan?.contactName,
        lentSince: copy.loan?.startedOn,
      })),
      files: book.files.map((file) => ({
        id: file.id,
        format: file.format,
        missing: file.missing || undefined,
      })),
      borrowedFrom: borrowed ? borrowedFrom(borrowed) : undefined,
      reading: readingShape(reading),
      cover: book.coverUrl !== null || undefined,
      outsideText: outside(book.description),
    };
  },
});

type Found = InferResponseType<
  Api["metadata"]["search"]["$get"],
  200
>["items"][number];

const resultLine = (result: Found) => ({
  isbn: result.isbn13 ?? undefined,
  ...cutWords(result),
  publishedYear: result.publishedYear ?? undefined,
  publisher: cut(result.publisher, 200),
  pageCount: result.pageCount ?? undefined,
  known: result.matches.map((match) =>
    knownLine({
      ...match,
      match: match.reason,
      inLibrary: isOwned(match),
    }),
  ),
  outsideText: outside(result.description, 500),
});

function uploadShape(contents: Contents) {
  const { kind, size } = contents;
  return contents.kind === "ebook"
    ? {
        kind,
        format: formatOf(contents),
        size,
        isProtected: contents.isProtected || undefined,
      }
    : {
        kind,
        size,
        length: clock(contents.duration),
        tracks: contents.tracks,
        chapters: contents.chapters,
      };
}

/** look_up_book with an upload: what it holds, and its book as the file tells it. */
async function lookAtUpload(api: Api, id: string) {
  const contents = await contentsOf(api, id);
  const candidate = fileCandidate(contents);
  const matches =
    contents.kind === "ebook"
      ? (contents.candidate?.matches ?? [])
      : contents.candidate.matches;
  const notes: string[] = [];
  if (!candidate?.title) {
    notes.push("The file names no title, so add_book needs a title.");
  }
  if (contents.kind === "ebook" && contents.isProtected) {
    notes.push(protectedNote);
  }
  if (contents.kind === "audiobook" && candidate?.series?.id === null) {
    notes.push(
      "The library does not have the series, so add_book creates it. If list_series has it under another name, give add_book that one.",
    );
  }
  const narrators =
    contents.kind === "audiobook" ? contents.candidate.narrators : [];
  // An e-book's series that the library lacks is not created with the book.
  const series =
    contents.kind === "audiobook" || candidate?.series?.id
      ? candidate?.series
      : undefined;
  return {
    upload: uploadShape(contents),
    results: candidate?.title
      ? [
          {
            ...resultLine({ ...candidate, matches }),
            narrators: narrators.length ? narrators : undefined,
            series: series ? seriesLine(series) : undefined,
            newSeries: (series && !series.id) || undefined,
          },
        ]
      : [],
    notes: notes.length ? notes : undefined,
  };
}

export const lookUpBook = defineTool({
  name: "look_up_book",
  description:
    "Asks the book catalogues about a book, by ISBN or by title and author, or tells what an upload (uploadId, from start_upload) holds and what its file says about the book; give exactly one of the three. It changes nothing. Under known, each result names the books Hootshelf already has that may be the same one.",
  input: z
    .strictObject({
      isbn: z.string().optional().describe("ISBN-10 or ISBN-13"),
      text: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe("Title, author or both"),
      uploadId: uploadId.optional(),
    })
    .refine(
      (input) =>
        [input.isbn, input.text, input.uploadId].filter(
          (value) => value !== undefined,
        ).length === 1,
      { message: "Give either isbn, text or uploadId" },
    ),
  writes: false,
  async run({ api }, { isbn, text = "", uploadId }) {
    if (uploadId !== undefined) return lookAtUpload(api, uploadId);
    let found: Found[];
    if (isbn === undefined) {
      const query = { q: text };
      found = (await unwrap(api.metadata.search.$get({ query }))).items;
    } else {
      // It goes into the path, so nothing but an ISBN may.
      const param = { isbn: isbn13Of(isbn) };
      found = [await unwrap(api.metadata.isbn[":isbn"].$get({ param }))];
    }
    return { results: found.map(resultLine) };
  },
});
