import * as queries from "@hootshelf/queries";
import { and, eq, or, sql } from "drizzle-orm";
import { type CursorPart, decodeCursor, toPage } from "../../api/pagination.ts";
import { countRows, type Db } from "../../db/client.ts";
import {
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
  user,
} from "../../db/schema.ts";

export { maxSuggestions } from "@hootshelf/queries";

export const librarySource: queries.LibrarySource = {
  person: user,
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

export type LibraryQuery = queries.LibraryFilters & {
  sort?: queries.LibrarySort;
  cursor?: string;
  limit: number;
};

export const searchCondition = (q: string) =>
  queries.searchCondition(librarySource, q);

const cursorParts: Record<queries.SortKey, CursorPart> = {
  id: "string",
  createdAt: "number",
  foldedTitle: "string",
  foldedSortKey: "string",
  withoutAuthor: "number",
  withoutPosition: "number",
  position: "number",
};

/** Rows that sort after `values` (keyset pagination over several keys). */
function after({ dir, keys }: queries.Sort, values: unknown[]) {
  const columns = queries.sortKeys(librarySource);
  const op = sql.raw(dir === "asc" ? ">" : "<");
  return or(
    ...keys.map((key, i) =>
      and(
        ...keys
          .slice(0, i)
          .map((earlier, j) => sql`${columns[earlier]} = ${values[j]}`),
        sql`${columns[key]} ${op} ${values[i]}`,
      ),
    ),
  );
}

/**
 * The books the household owns, filtered and sorted for the Library. `total`
 * counts every match, not just this page.
 */
export function listLibrary(db: Db, userId: string, query: LibraryQuery) {
  const sort = queries.librarySort(query);
  const matches = queries.libraryWhere(db, librarySource, userId, query);
  const total = countRows(db, book, matches);
  const unseen = query.cursor
    ? after(
        sort,
        decodeCursor(
          query.cursor,
          sort.keys.map((key) => cursorParts[key]),
        ),
      )
    : undefined;

  const rows = db
    .select({
      ...queries.libraryColumns(librarySource),
      sortKeys: queries.sortKeys(librarySource),
    })
    .from(book)
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(and(matches, unseen))
    .orderBy(...queries.orderBy(librarySource, sort))
    .limit(query.limit + 1)
    .all();

  const page = toPage(rows, query.limit, (row) =>
    sort.keys.map((key) => row.sortKeys[key]),
  );
  return {
    items: queries.libraryItems(db, librarySource, userId, page.items),
    nextCursor: page.nextCursor,
    total,
  };
}

export const listLanguages = (db: Db) =>
  queries.listLanguages(db, librarySource);

export const libraryFacets = (
  db: Db,
  userId: string,
  filters: queries.LibraryFilters,
) => queries.libraryFacets(db, librarySource, userId, filters);

export const libraryShelves = (
  db: Db,
  userId: string,
  query: queries.LibraryFilters & { sort?: queries.LibrarySort },
) => queries.libraryShelves(db, librarySource, userId, query);

export const suggestBooks = (db: Db, userId: string, q: string) =>
  queries.suggestBooks(db, librarySource, userId, q);

export const librarySummary = (db: Db) =>
  queries.librarySummary(db, librarySource);
