// The Library and Book screens' answers from the local copy, equal to what
// GET /books, /books/facets, /books/shelves, /books/suggestions,
// /books/summary and /books/{id} answer for the same data. The queries are the
// server's own, from packages/queries; the parity tests in library.test.ts
// compare the answers.

import { facetOf } from "@hootshelf/core";
import * as queries from "@hootshelf/queries";
import { count, eq } from "drizzle-orm";
import type { InferRequestType, InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import {
  audioTrack,
  book,
  bookFile,
  bookIdentifier,
  contact,
  copy,
  genre,
  type LocalDb,
  loan,
  location,
  member,
  reading,
  readingProgress,
  series,
} from "./schema.ts";

export { coverUrls } from "@hootshelf/queries";

type Api = ReturnType<typeof createApi>;
type LibraryPage = InferResponseType<Api["books"]["$get"], 200>;
export type LibraryItem = LibraryPage["items"][number];
export type LibraryFacets = InferResponseType<
  Api["books"]["facets"]["$get"],
  200
>;
export type LibraryShelves = InferResponseType<
  Api["books"]["shelves"]["$get"],
  200
>;
export type BookSuggestions = InferResponseType<
  Api["books"]["suggestions"]["$get"],
  200
>;
export type LibrarySummary = InferResponseType<
  Api["books"]["summary"]["$get"],
  200
>;
export type BookDetail = InferResponseType<Api["books"][":id"]["$get"], 200>;
/** The filters and sort of `GET /books`, without paging. */
export type LibraryQuery = Omit<
  InferRequestType<Api["books"]["$get"]>["query"],
  "cursor" | "limit"
>;

export const source: queries.LibrarySource = {
  person: member,
  audioTrack,
  book,
  bookFile,
  bookIdentifier,
  contact,
  copy,
  genre,
  loan,
  location,
  reading,
  readingProgress,
  series,
};

/** As `GET /books/facets`: the books each value of each filter would show. */
export const libraryFacets = (
  db: LocalDb,
  userId: string,
  query: LibraryQuery = {},
): LibraryFacets => queries.libraryFacets(db, source, userId, query);

/**
 * What the whole library offers to filter by: `libraryFacets` without a filter,
 * and how many books are lent. Books about to go can be left out.
 */
export function libraryChoices(
  db: LocalDb,
  userId: string,
  without: readonly string[] = [],
) {
  const facets = queries.libraryFacets(db, source, userId, { without });
  const lent = db
    .select({ n: count() })
    .from(book)
    .where(
      queries.libraryWhere(db, source, userId, {
        availability: "lent",
        without,
      }),
    )
    .get();
  return {
    ...facets,
    availability: facetOf(facets.genre.any, [["lent", lent?.n ?? 0]]),
  };
}

/** As `GET /books/shelves`: where every copy of the matching books stands. */
export const libraryShelves = (
  db: LocalDb,
  userId: string,
  query: LibraryQuery = {},
): LibraryShelves => queries.libraryShelves(db, source, userId, query);

/** As `GET /books/languages`: the books' languages. */
export const listLanguages = (db: LocalDb) => queries.listLanguages(db, source);

/**
 * The books the household owns, filtered and sorted for the Library, all at
 * once. `userId` is whose reading status `reading` filters on and items show.
 */
export function listLibrary(
  db: LocalDb,
  userId: string,
  query: LibraryQuery = {},
): Omit<LibraryPage, "nextCursor"> {
  const rows = db
    .select(queries.libraryColumns(source))
    .from(book)
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(queries.libraryWhere(db, source, userId, query))
    .orderBy(...queries.orderBy(source, queries.librarySort(query)))
    .all();
  const items = queries.libraryItems(db, source, userId, rows, {
    wholeTables: true,
  });
  return { items, total: items.length };
}

/** As `GET /books/suggestions`. */
export const suggestBooks = (
  db: LocalDb,
  userId: string,
  q: string,
): BookSuggestions => queries.suggestBooks(db, source, userId, q);

/** Figures for the Library header. */
export const librarySummary = (db: LocalDb): LibrarySummary =>
  queries.librarySummary(db, source);

/**
 * The book with its copies and files; null where the API answers 404.
 * `userId` is whose reading status the books of its series show; without it
 * they show none, which suits the screens that do not show them.
 */
export const getBook = (
  db: LocalDb,
  id: string,
  userId = "",
): BookDetail | null =>
  // Only the server can see whether a file is still in its library folder;
  // the phone shows every file as present.
  queries.getBook(db, source, id, userId, () => false);
