import {
  closeMatches,
  facetOf,
  fold,
  normalizeIsbn,
  shareOf,
} from "@hootshelf/core";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  not,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { type CursorPart, decodeCursor, toPage } from "../../api/pagination.ts";
import { countRows, type Db } from "../../db/client.ts";
import {
  book,
  bookFile,
  bookIdentifier,
  copy,
  ebookFormats,
  type fileFormats,
  genre,
  loan,
  location,
  reading,
  series,
} from "../../db/schema.ts";
import {
  countPlaces,
  locationPaths,
  locationWithDescendants,
} from "../locations/service.ts";
import { latestEntry } from "../reading/share.ts";
import { copiesWithLoans, isActiveLend } from "./copies.ts";
import { coverUrls } from "./covers.ts";
import { isOwned, type ReadingStatus } from "./service.ts";

export type LibrarySort = "added" | "title" | "author";

export type LibraryQuery = {
  q?: string;
  locationId?: string;
  availability?: "shelf" | "lent";
  format?: "print" | "ebook" | "audiobook";
  reading?: ReadingStatus | "none";
  /** A genre's id, or "none" for books without one. */
  genre?: string;
  /** A series's id. */
  series?: string;
  sort?: LibrarySort;
  cursor?: string;
  limit: number;
};

export type GenreRef = { id: string; key: string | null; name: string | null };

export const genreRef = { id: genre.id, key: genre.key, name: genre.name };

const hasCopy = exists(
  sql`(select 1 from ${copy} where ${copy.bookId} = ${book.id})`,
);

const hasFileOf = (formats: (typeof fileFormats)[number][]) =>
  exists(
    sql`(select 1 from ${bookFile} where ${bookFile.bookId} = ${book.id} and ${inArray(bookFile.format, formats)})`,
  );

const hasEbook = hasFileOf([...ebookFormats]);

const hasAudiobook = hasFileOf(["audio"]);

export const ownedBook = isOwned(sql.raw('"book"."id"'));

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

const contains = (column: SQLWrapper, value: string) =>
  sql`${column} like ${`%${escapeLike(value)}%`} escape '\\'`;

export function searchCondition(q: string) {
  const folded = fold(q);
  // A query of nothing but marks folds to "", which would match every book.
  const conditions = [
    folded ? contains(book.foldedSearchText, folded) : sql`0`,
  ];
  // A subquery rather than a join, so the count and the suggestions need none.
  if (folded) {
    conditions.push(
      exists(
        sql`(select 1 from ${series} where ${series.id} = ${book.seriesId} and ${contains(series.foldedName, folded)})`,
      ),
    );
  }
  const compact = q.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d+X?$/.test(compact)) {
    const isbn = normalizeIsbn(compact) ?? compact;
    conditions.push(
      exists(
        sql`(select 1 from ${bookIdentifier} where ${bookIdentifier.bookId} = ${book.id} and ${contains(bookIdentifier.isbn13, isbn)})`,
      ),
    );
  }
  return or(...conditions);
}

export const currentReadingStatus = (userId: string) =>
  sql`(select ${reading.status} from ${reading} where ${reading.userId} = ${userId} and ${reading.bookId} = ${book.id} order by ${reading.createdAt} desc, ${reading.id} desc limit 1)`;

type SortKey = {
  expr: SQL | SQLWrapper;
  type: CursorPart;
  of: (row: SortRow) => string | number;
};

type SortRow = {
  id: string;
  sortAs: string;
  foldedTitle: string;
  foldedSortKey: string;
  createdAt: number;
  seriesPosition: number | null;
};

// Parenthesised because `after` appends comparisons to it.
const withoutAuthor = sql`(${book.sortAs} = '')`;

export const withoutSeriesPosition = sql`(${book.seriesPosition} is null)`;

export const seriesPositionKey = sql`coalesce(${book.seriesPosition}, 0)`;

const seriesSort: { dir: "asc" | "desc"; keys: SortKey[] } = {
  dir: "asc",
  keys: [
    {
      expr: withoutSeriesPosition,
      type: "number",
      of: (r) => Number(r.seriesPosition === null),
    },
    {
      expr: seriesPositionKey,
      type: "number",
      of: (r) => r.seriesPosition ?? 0,
    },
    { expr: book.foldedTitle, type: "string", of: (r) => r.foldedTitle },
    { expr: book.id, type: "string", of: (r) => r.id },
  ],
};

const sorts: Record<LibrarySort, { dir: "asc" | "desc"; keys: SortKey[] }> = {
  added: {
    dir: "desc",
    keys: [
      { expr: book.createdAt, type: "number", of: (r) => r.createdAt },
      { expr: book.id, type: "string", of: (r) => r.id },
    ],
  },
  title: {
    dir: "asc",
    keys: [
      { expr: book.foldedTitle, type: "string", of: (r) => r.foldedTitle },
      { expr: book.id, type: "string", of: (r) => r.id },
    ],
  },
  author: {
    dir: "asc",
    keys: [
      {
        expr: withoutAuthor,
        type: "number",
        of: (r) => Number(r.sortAs === ""),
      },
      { expr: book.foldedSortKey, type: "string", of: (r) => r.foldedSortKey },
      { expr: book.foldedTitle, type: "string", of: (r) => r.foldedTitle },
      { expr: book.id, type: "string", of: (r) => r.id },
    ],
  },
};

/** Rows that sort after `values` (keyset pagination over several keys). */
function after(keys: SortKey[], dir: "asc" | "desc", values: unknown[]) {
  const op = sql.raw(dir === "asc" ? ">" : "<");
  return or(
    ...keys.map((key, i) =>
      and(
        ...keys
          .slice(0, i)
          .map((earlier, j) => sql`${earlier.expr} = ${values[j]}`),
        sql`${key.expr} ${op} ${values[i]}`,
      ),
    ),
  );
}

/** What a Library item is built from (`toLibraryItems`), with its sort keys. */
const libraryColumns = {
  id: book.id,
  title: book.title,
  authors: book.authors,
  sortAs: book.sortAs,
  foldedTitle: book.foldedTitle,
  foldedSortKey: book.foldedSortKey,
  pageCount: book.pageCount,
  duration: book.duration,
  coverPath: book.coverPath,
  createdAt: book.createdAt,
  ebook: sql`${hasEbook}`.mapWith(Boolean),
  audiobook: sql`${hasAudiobook}`.mapWith(Boolean),
  genre: genreRef,
  seriesId: book.seriesId,
  seriesName: series.name,
  seriesPosition: book.seriesPosition,
};

/** The search and filters of the Library, without sort and paging. */
type LibraryFilters = Omit<LibraryQuery, "sort" | "cursor" | "limit">;

/** `locationId` of the books with a copy that is in no location. */
const unplaced = "none";

const hasFormat = {
  print: hasCopy,
  ebook: hasEbook,
  audiobook: hasAudiobook,
};

/** What a book of the Library matching `query` fulfils. */
function libraryConditions(db: Db, userId: string, query: LibraryFilters) {
  const conditions: (SQL | undefined)[] = [ownedBook];

  const q = query.q?.trim();
  if (q) conditions.push(searchCondition(q));
  if (query.locationId) {
    const here =
      query.locationId === unplaced
        ? isNull(copy.locationId)
        : inArray(
            copy.locationId,
            locationWithDescendants(db, query.locationId),
          );
    conditions.push(
      exists(
        db
          .select({ id: copy.id })
          .from(copy)
          .where(and(eq(copy.bookId, book.id), here)),
      ),
    );
  }
  // As an item's `availability`: lent when it has copies and every one is
  // lent out, on the shelf otherwise (also with no copy, owned as a file).
  const hasUnlentCopy = exists(
    db
      .select({ id: copy.id })
      .from(copy)
      .where(
        and(
          eq(copy.bookId, book.id),
          not(
            exists(
              db
                .select({ id: loan.id })
                .from(loan)
                .where(and(eq(loan.copyId, copy.id), isActiveLend)),
            ),
          ),
        ),
      ),
  );
  if (query.availability === "lent") {
    conditions.push(and(hasCopy, not(hasUnlentCopy)));
  } else if (query.availability === "shelf") {
    conditions.push(or(hasUnlentCopy, not(hasCopy)));
  }
  if (query.format) conditions.push(hasFormat[query.format]);
  if (query.reading === "none") {
    conditions.push(sql`${currentReadingStatus(userId)} is null`);
  } else if (query.reading) {
    conditions.push(sql`${currentReadingStatus(userId)} = ${query.reading}`);
  }
  if (query.genre === "none") conditions.push(isNull(book.genreId));
  else if (query.genre) conditions.push(eq(book.genreId, query.genre));
  if (query.series) conditions.push(eq(book.seriesId, query.series));
  return conditions;
}

/**
 * How many books each value of each filter would show, with the search and
 * the other filters applied: what the Library offers to choose from.
 */
export function libraryFacets(db: Db, userId: string, query: LibraryFilters) {
  const without = (key: keyof typeof query) =>
    and(...libraryConditions(db, userId, { ...query, [key]: undefined }));
  const grouped = (where: SQL | undefined, value: SQL<string | null>) =>
    db
      .select({ value, count: count() })
      .from(book)
      // The join makes Drizzle name `value`'s columns with their table.
      .leftJoin(series, eq(series.id, book.seriesId))
      .where(where)
      .groupBy(value)
      .all()
      .flatMap((row) =>
        row.value === null ? [] : [[row.value, row.count] as const],
      );
  const facet = (
    key: "genre" | "reading" | "series",
    value: SQL<string | null>,
  ) => {
    const where = without(key);
    return facetOf(countRows(db, book, where), grouped(where, value));
  };

  const anywhere = without("locationId");
  const anyFormat = without("format");
  return {
    location: facetOf(
      countRows(db, book, anywhere),
      locationCounts(db, anywhere),
    ),
    genre: facet("genre", sql<string>`coalesce(${book.genreId}, 'none')`),
    format: facetOf(
      countRows(db, book, anyFormat),
      (["print", "ebook", "audiobook"] as const).map(
        (format) =>
          [
            format,
            countRows(db, book, and(anyFormat, hasFormat[format])),
          ] as const,
      ),
    ),
    reading: facet(
      "reading",
      sql<string>`coalesce(${currentReadingStatus(userId)}, 'none')`,
    ),
    series: facet("series", sql<string | null>`${book.seriesId}`),
  };
}

/** Books per location, those inside it included, and `unplaced` ones. */
function locationCounts(db: Db, where: SQL | undefined) {
  const placed = db
    .selectDistinct({ locationId: copy.locationId, bookId: copy.bookId })
    .from(copy)
    .innerJoin(book, eq(book.id, copy.bookId))
    .where(where)
    .all();
  const parents = new Map(
    db
      .select({ id: location.id, parentId: location.parentId })
      .from(location)
      .all()
      .map((row) => [row.id, row.parentId]),
  );
  const books = new Map<string, Set<string>>();
  for (const { locationId, bookId } of placed) {
    for (
      let id: string | null | undefined = locationId ?? unplaced;
      id;
      id = parents.get(id)
    ) {
      books.set(id, (books.get(id) ?? new Set()).add(bookId));
    }
  }
  return [...books].map(([id, ids]) => [id, ids.size] as const);
}

/**
 * The books the household owns, filtered and sorted for the Library. `total`
 * counts every match, not just this page.
 */
export function listLibrary(db: Db, userId: string, query: LibraryQuery) {
  const sort =
    query.series && !query.sort ? seriesSort : sorts[query.sort ?? "added"];
  const conditions = libraryConditions(db, userId, query);
  const total = countRows(db, book, and(...conditions));
  if (query.cursor) {
    const values = decodeCursor(
      query.cursor,
      sort.keys.map((key) => key.type),
    );
    conditions.push(after(sort.keys, sort.dir, values));
  }

  const order = sort.dir === "asc" ? asc : desc;
  const rows = db
    .select(libraryColumns)
    .from(book)
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(and(...conditions))
    .orderBy(...sort.keys.map((key) => order(key.expr)))
    .limit(query.limit + 1)
    .all();

  const page = toPage(rows, query.limit, (row) =>
    sort.keys.map((key) => key.of(row)),
  );
  return {
    items: toLibraryItems(db, userId, page.items),
    nextCursor: page.nextCursor,
    total,
  };
}

/** How many close matches `suggestBooks` gives at most. */
export const maxSuggestions = 5;

/**
 * Books the household owns whose title or authors come close to `q`, for a
 * search with a typo (`closeMatches`), best first. Books the search itself
 * finds are left out, so with a match there is nothing to suggest.
 */
export function suggestBooks(db: Db, userId: string, q: string) {
  const query = q.trim();
  if (!query) return { items: [] };
  const found = searchCondition(query);
  const entries = db
    .select({ id: book.id, text: book.foldedSearchText })
    .from(book)
    .where(and(ownedBook, found && not(found)))
    .all();
  const ids = closeMatches(query, entries, maxSuggestions);
  if (ids.length === 0) return { items: [] };

  const rows = db
    .select(libraryColumns)
    .from(book)
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(inArray(book.id, ids))
    .all();
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ranked = ids.flatMap((id) => byId.get(id) ?? []);
  return { items: toLibraryItems(db, userId, ranked) };
}

function toLibraryItems(
  db: Db,
  userId: string,
  rows: {
    id: string;
    title: string;
    authors: string[];
    pageCount: number | null;
    duration: number | null;
    coverPath: string | null;
    ebook: boolean;
    audiobook: boolean;
    genre: GenreRef | null;
    seriesId: string | null;
    seriesName: string | null;
    seriesPosition: number | null;
  }[],
) {
  const ids = rows.map((row) => row.id);
  const copies = copiesWithLoans(db, ids);
  const files = db
    .select({
      id: bookFile.id,
      bookId: bookFile.bookId,
      createdAt: bookFile.createdAt,
    })
    .from(bookFile)
    .where(inArray(bookFile.bookId, ids))
    .orderBy(asc(bookFile.format))
    .all();
  const readings = currentReadings(db, userId, ids);
  const paths = locationPaths(db);

  return rows.map((row) => {
    const own = copies.filter((c) => c.bookId === row.id);
    const available = own.find((c) => c.contactName === null);
    const current = readings.get(row.id);
    const share = current ? shareOf(current, row) : null;
    return {
      id: row.id,
      title: row.title,
      authors: row.authors,
      pageCount: row.pageCount,
      duration: row.duration,
      ...coverUrls(row.id, row.coverPath),
      copyCount: own.length,
      copyIds: own.map((c) => c.id),
      files: files
        .filter((f) => f.bookId === row.id)
        .map(({ id, createdAt }) => ({ id, createdAt })),
      ebook: row.ebook,
      audiobook: row.audiobook,
      genre: row.genre,
      series:
        row.seriesId && row.seriesName
          ? {
              id: row.seriesId,
              name: row.seriesName,
              position: row.seriesPosition,
            }
          : null,
      availability:
        own.length > 0 && !available ? ("lent" as const) : ("shelf" as const),
      locationPath: available?.locationId
        ? (paths.get(available.locationId) ?? [])
        : [],
      lentTo: available ? null : (own[0]?.contactName ?? null),
      reading: current
        ? {
            status: current.status,
            progress:
              current.status === "reading" && share !== null
                ? Math.round(share * 100)
                : null,
          }
        : null,
    };
  });
}

/** The user's latest reading of each book, with the last page reached. */
function currentReadings(db: Db, userId: string, bookIds: string[]) {
  const latest = new Map<
    string,
    { status: ReadingStatus; page: number | null; time: number | null }
  >();
  if (bookIds.length === 0) return latest;
  const rows = db
    .select({ id: reading.id, bookId: reading.bookId, status: reading.status })
    .from(reading)
    .where(and(eq(reading.userId, userId), inArray(reading.bookId, bookIds)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all();
  const chosen: typeof rows = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.bookId)) continue;
    seen.add(row.bookId);
    chosen.push(row);
  }
  if (chosen.length === 0) return latest;
  const progressRows = db
    .select({ id: reading.id, ...latestEntry })
    .from(reading)
    .where(
      inArray(
        reading.id,
        chosen.map((row) => row.id),
      ),
    )
    .all();
  const progressByReading = new Map(progressRows.map((row) => [row.id, row]));
  for (const row of chosen) {
    const progress = progressByReading.get(row.id);
    latest.set(row.bookId, {
      status: row.status,
      page: progress?.page ?? null,
      time: progress?.time ?? null,
    });
  }
  return latest;
}

/** Figures for the Library header. */
export function librarySummary(db: Db) {
  return {
    books: countRows(db, book, ownedBook),
    locations: countPlaces(db),
    lentOut: countRows(db, loan, isActiveLend),
  };
}
