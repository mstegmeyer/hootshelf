import { existsSync } from "node:fs";
import { join } from "node:path";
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
  max,
  ne,
  not,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import {
  ApiError,
  sqliteErrorCode,
  throwConstraintConflict,
} from "../../api/errors.ts";
import { type CursorPart, decodeCursor, toPage } from "../../api/pagination.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import { countRows, type Db, type DbOrTx } from "../../db/client.ts";
import {
  audioTrack,
  book,
  bookFile,
  type bookFormats,
  bookIdentifier,
  contact,
  copy,
  ebookFormats,
  type fileFormats,
  genre,
  loan,
  location,
  reading,
  readingProgress,
  type readingStatuses,
  series,
  user,
} from "../../db/schema.ts";
import { audiobookMissing } from "../audiobooks/store.ts";
import { fileUrl } from "../files/common.ts";
import { assertGenreExists } from "../genres/service.ts";
import {
  countPlaces,
  locationPaths,
  locationWithDescendants,
} from "../locations/service.ts";
import { latestEntry } from "../reading/share.ts";
import { assertSeriesExists, findOrCreateSeries } from "../series/service.ts";
import { coverUrls, deleteCoverFiles } from "./covers.ts";
import { bookNotFound } from "./find.ts";
import { withFolded } from "./fold.ts";
import { assertNotBeyondEnd } from "./length-check.ts";
import { guessSortKey } from "./sort-key.ts";

export type BookFormat = (typeof bookFormats)[number];
export type ReadingStatus = (typeof readingStatuses)[number];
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

export type BookInput = {
  title: string;
  subtitle?: string | null;
  authors?: string[];
  description?: string | null;
  pageCount?: number | null;
  duration?: number | null;
  publishedYear?: number | null;
  language?: string | null;
  genreId?: string | null;
  seriesId?: string | null;
  seriesName?: string;
  seriesPosition?: number | null;
  /** ISBN-13s as returned by `normalizeIsbn`. */
  isbns?: string[];
};

export type CopyInput = {
  locationId?: string | null;
  format?: BookFormat | null;
  note?: string | null;
};

export type GenreRef = { id: string; key: string | null; name: string | null };

const genreRef = { id: genre.id, key: genre.key, name: genre.name };

const copyNotFound = () => new ApiError(404, "not_found", "Copy not found");

const isActiveLend = and(eq(loan.direction, "lent"), isNull(loan.endedOn));

const hasCopy = exists(
  sql`(select 1 from ${copy} where ${copy.bookId} = ${book.id})`,
);
const hasFileOf = (formats: (typeof fileFormats)[number][]) =>
  exists(
    sql`(select 1 from ${bookFile} where ${bookFile.bookId} = ${book.id} and ${inArray(bookFile.format, formats)})`,
  );
const hasEbook = hasFileOf([...ebookFormats]);
const hasAudiobook = hasFileOf(["audio"]);
/**
 * Whether the household owns the book that `bookId` (a qualified column,
 * written out) names: a copy or a file puts it in the Library.
 */
export const isOwned = (bookId: SQL) =>
  sql`(exists (select 1 from "copy" where "copy"."book_id" = ${bookId}) or exists (select 1 from "book_file" where "book_file"."book_id" = ${bookId}))`;
const ownedBook = isOwned(sql.raw('"book"."id"'));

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

const currentReadingStatus = (userId: string) =>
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
const withoutSeriesPosition = sql`(${book.seriesPosition} is null)`;
const seriesPositionKey = sql`coalesce(${book.seriesPosition}, 0)`;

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
    .select({ id: bookFile.id, bookId: bookFile.bookId })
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
      fileIds: files.filter((f) => f.bookId === row.id).map((f) => f.id),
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

/** The books' copies as the API shows them, by book: where each is and who has it. */
export function copyDetails(db: Db, bookIds: string[]) {
  const copies = copiesWithLoans(db, bookIds);
  const paths = locationPaths(db);
  const byBook = new Map(bookIds.map((id) => [id, [] as CopyDetail[]]));
  for (const c of copies) {
    byBook.get(c.bookId)?.push({
      id: c.id,
      format: c.format,
      note: c.note,
      location: c.locationId
        ? { id: c.locationId, path: paths.get(c.locationId) ?? [] }
        : null,
      loan:
        c.contactName !== null && c.lentSince !== null
          ? { contactName: c.contactName, startedOn: c.lentSince }
          : null,
    });
  }
  return byBook;
}

type CopyDetail = {
  id: string;
  format: BookFormat | null;
  note: string | null;
  location: { id: string; path: string[] } | null;
  loan: { contactName: string; startedOn: string } | null;
};

function copiesWithLoans(db: Db, bookIds: string[]) {
  if (bookIds.length === 0) return [];
  return db
    .select({
      id: copy.id,
      bookId: copy.bookId,
      locationId: copy.locationId,
      format: copy.format,
      note: copy.note,
      createdAt: copy.createdAt,
      contactName: contact.name,
      lentSince: loan.startedOn,
    })
    .from(copy)
    .leftJoin(loan, and(eq(loan.copyId, copy.id), isActiveLend))
    .leftJoin(contact, eq(contact.id, loan.contactId))
    .where(inArray(copy.bookId, bookIds))
    .orderBy(asc(copy.createdAt), asc(copy.id))
    .all();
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

export function getBook(
  db: Db,
  { ebookDir, audiobookDir }: Paths,
  id: string,
  userId: string,
) {
  const row = db
    .select({
      book,
      createdByName: user.name,
      genre: genreRef,
      seriesName: series.name,
    })
    .from(book)
    .leftJoin(user, eq(user.id, book.createdBy))
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(eq(book.id, id))
    .get();
  if (!row) throw bookNotFound();
  const identifiers = db
    .select({ isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .where(eq(bookIdentifier.bookId, id))
    .orderBy(asc(bookIdentifier.isbn13))
    .all();
  const copies = copyDetails(db, [id]);
  const files = db
    .select()
    .from(bookFile)
    .where(eq(bookFile.bookId, id))
    .orderBy(asc(bookFile.format))
    .all();
  const audioTracks = db
    .select({
      fileId: audioTrack.fileId,
      path: audioTrack.path,
      duration: audioTrack.duration,
    })
    .from(audioTrack)
    .innerJoin(bookFile, eq(bookFile.id, audioTrack.fileId))
    .where(eq(bookFile.bookId, id))
    .all();
  const b = row.book;
  const seriesDetail =
    b.seriesId && row.seriesName
      ? {
          id: b.seriesId,
          name: row.seriesName,
          position: b.seriesPosition,
          books: db
            .select({
              id: book.id,
              title: book.title,
              position: book.seriesPosition,
              inLibrary: sql`${ownedBook}`.mapWith(Boolean),
              myStatus: sql<ReadingStatus | null>`${currentReadingStatus(userId)}`,
            })
            .from(book)
            .where(eq(book.seriesId, b.seriesId))
            .orderBy(
              asc(withoutSeriesPosition),
              asc(seriesPositionKey),
              asc(book.foldedTitle),
              asc(book.id),
            )
            .all(),
        }
      : null;
  return {
    id: b.id,
    title: b.title,
    subtitle: b.subtitle,
    authors: b.authors,
    sortAs: b.sortAs,
    description: b.description,
    pageCount: b.pageCount,
    duration: b.duration,
    publishedYear: b.publishedYear,
    language: b.language,
    genre: row.genre,
    series: seriesDetail,
    isbns: identifiers.map((i) => i.isbn13),
    ...coverUrls(b.id, b.coverPath),
    sources: b.sources,
    createdAt: b.createdAt,
    createdBy:
      b.createdBy && row.createdByName
        ? { id: b.createdBy, name: row.createdByName }
        : null,
    copies: copies.get(id) ?? [],
    files: files.map((f) => {
      const tracks = audioTracks.filter((t) => t.fileId === f.id);
      return {
        id: f.id,
        format: f.format,
        size: f.size,
        url: fileUrl(f),
        path: f.path,
        isProtected: f.isProtected,
        missing:
          f.format === "audio"
            ? audiobookMissing(audiobookDir, f, tracks)
            : !existsSync(join(ebookDir, f.path)),
        duration:
          f.format === "audio"
            ? tracks.reduce((sum, t) => sum + t.duration, 0)
            : null,
        tracks: f.format === "audio" ? tracks.length : null,
      };
    }),
  };
}

export function assertIsbnsFree(
  db: Pick<DbOrTx, "select">,
  isbns: string[],
  bookId?: string,
) {
  if (isbns.length === 0) return;
  const taken = db
    .select({ bookId: bookIdentifier.bookId })
    .from(bookIdentifier)
    .where(
      and(
        inArray(bookIdentifier.isbn13, isbns),
        bookId ? ne(bookIdentifier.bookId, bookId) : undefined,
      ),
    )
    .get();
  if (taken) {
    throw new ApiError(
      409,
      "isbn_taken",
      "A book with this ISBN already exists",
      { bookId: taken.bookId },
    );
  }
}

export function assertLocationExists(
  db: Pick<DbOrTx, "select">,
  locationId: string | null | undefined,
) {
  if (!locationId) return;
  const found = db
    .select({ id: location.id })
    .from(location)
    .where(eq(location.id, locationId))
    .get();
  if (!found) throw new ApiError(400, "bad_request", "Unknown location");
}

/** The book's columns apart from title and authors, which `withFolded` writes. */
const bookFields = (input: Partial<BookInput>) => ({
  subtitle: input.subtitle,
  description: input.description,
  pageCount: input.pageCount,
  duration: input.duration,
  publishedYear: input.publishedYear,
  language: input.language,
  genreId: input.genreId,
  seriesId: input.seriesId,
  seriesPosition: input.seriesPosition,
});

export const unique = (values: string[]) => [...new Set(values)];

function resolveBookSeries(
  tx: DbOrTx,
  input: Pick<BookInput, "seriesId" | "seriesName">,
  clock?: Clock,
): string | null | undefined {
  if (input.seriesId !== undefined && input.seriesName !== undefined) {
    throw new ApiError(
      400,
      "validation_failed",
      "seriesName: Give either seriesId or seriesName, not both",
    );
  }
  if (input.seriesName !== undefined) {
    return findOrCreateSeries(tx, input.seriesName, clock);
  }
  assertSeriesExists(tx, input.seriesId);
  return input.seriesId;
}

/**
 * Creates a book, optionally with its first copy. A non-empty `sortAs` is the
 * sort key; otherwise it is guessed from the first author. Returns the new id.
 */
export function createBook(
  db: Db,
  userId: string,
  input: BookInput & {
    sortAs?: string;
    copy?: CopyInput;
    sources?: string[];
  },
  clock: Clock,
) {
  const isbns = unique(input.isbns ?? []);
  const at = clock.now();
  return db.transaction((tx) => {
    assertIsbnsFree(tx, isbns);
    assertLocationExists(tx, input.copy?.locationId);
    assertGenreExists(tx, input.genreId);
    const seriesId = resolveBookSeries(tx, input, clock);
    try {
      const created = tx
        .insert(book)
        .values({
          ...bookFields(input),
          seriesId,
          seriesPosition: seriesId ? (input.seriesPosition ?? null) : null,
          ...withFolded({
            title: input.title,
            authors: input.authors ?? [],
            sortAs: input.sortAs || guessSortKey(input.authors ?? []),
          }),
          sources: input.sources ?? [],
          createdBy: userId,
          createdAt: at,
          updatedAt: at,
        })
        .returning({ id: book.id })
        .get();
      for (const isbn13 of isbns) {
        tx.insert(bookIdentifier).values({ bookId: created.id, isbn13 }).run();
      }
      if (input.copy) {
        tx.insert(copy)
          .values({
            ...input.copy,
            bookId: created.id,
            createdBy: userId,
            createdAt: at,
          })
          .run();
      }
      return created.id;
    } catch (error) {
      throwConstraintConflict(error, {
        unique: "A conflicting book already exists",
        foreignKey: "A referenced record was removed",
        afterUnique: () => assertIsbnsFree(tx, isbns),
      });
    }
  });
}

/**
 * The sort key changes only when `sortAs` or `authors` is sent, so that other
 * edits keep a key the user corrected by hand. A non-empty `sortAs` is stored
 * as given; otherwise the key is guessed from the first author. Returns
 * whether the title or the authors changed.
 */
export function updateBook(
  db: Db,
  id: string,
  input: Partial<BookInput> & { sortAs?: string },
  clock?: Clock,
) {
  const isbns = input.isbns && unique(input.isbns);
  return db.transaction((tx) => {
    const current = tx
      .select({
        title: book.title,
        authors: book.authors,
        sortAs: book.sortAs,
        pageCount: book.pageCount,
        duration: book.duration,
        seriesId: book.seriesId,
      })
      .from(book)
      .where(eq(book.id, id))
      .get();
    if (!current) throw bookNotFound();
    if (input.duration !== undefined && input.duration !== current.duration) {
      const audiobook = tx
        .select({ id: bookFile.id })
        .from(bookFile)
        .where(and(eq(bookFile.bookId, id), eq(bookFile.format, "audio")))
        .get();
      if (audiobook) {
        throw new ApiError(
          409,
          "duration_from_audiobook",
          "The length comes from the audiobook",
        );
      }
      assertNotBeyondEnd(tx, id, input.duration);
    }
    if (
      input.pageCount !== undefined &&
      input.pageCount !== current.pageCount
    ) {
      const maxPage = tx
        .select({ page: max(readingProgress.page) })
        .from(readingProgress)
        .innerJoin(reading, eq(reading.id, readingProgress.readingId))
        .where(eq(reading.bookId, id))
        .get()?.page;
      if (
        maxPage != null &&
        (input.pageCount === null || input.pageCount < maxPage)
      ) {
        throw new ApiError(
          400,
          "beyond_last_page",
          "Progress is already logged beyond that page count",
          { page: maxPage },
        );
      }
    }
    const titleOrAuthorsChanged =
      (input.title !== undefined && input.title !== current.title) ||
      (input.authors !== undefined &&
        input.authors.join("\n") !== current.authors.join("\n"));
    if (isbns) assertIsbnsFree(tx, isbns, id);
    assertGenreExists(tx, input.genreId);
    const seriesId = resolveBookSeries(tx, input, clock);
    const nextSeriesId = seriesId !== undefined ? seriesId : current.seriesId;
    const sortAs =
      input.sortAs === undefined && input.authors === undefined
        ? current.sortAs
        : input.sortAs || guessSortKey(input.authors ?? current.authors);
    const textSent =
      input.title !== undefined ||
      input.authors !== undefined ||
      input.sortAs !== undefined;
    const fields = {
      ...bookFields(input),
      ...(seriesId !== undefined ? { seriesId } : {}),
      ...(nextSeriesId === null &&
      (seriesId !== undefined || input.seriesPosition !== undefined)
        ? { seriesPosition: null }
        : {}),
      ...(textSent
        ? withFolded({
            title: input.title ?? current.title,
            authors: input.authors ?? current.authors,
            sortAs,
          })
        : {}),
    };
    try {
      if (Object.values(fields).some((value) => value !== undefined)) {
        tx.update(book).set(fields).where(eq(book.id, id)).run();
      }
      if (isbns) {
        tx.delete(bookIdentifier).where(eq(bookIdentifier.bookId, id)).run();
        for (const isbn13 of isbns) {
          tx.insert(bookIdentifier).values({ bookId: id, isbn13 }).run();
        }
      }
    } catch (error) {
      throwConstraintConflict(error, {
        unique: "A conflicting book already exists",
        foreignKey: "A referenced record was removed",
        afterUnique: () => {
          if (isbns) assertIsbnsFree(tx, isbns, id);
        },
      });
    }
    return { titleOrAuthorsChanged };
  });
}

export function addCopy(
  db: Db,
  clock: Clock,
  userId: string,
  bookId: string,
  input: CopyInput,
) {
  const found = db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!found) throw bookNotFound();
  assertLocationExists(db, input.locationId);
  db.insert(copy)
    .values({
      ...input,
      bookId,
      createdBy: userId,
      createdAt: clock.now(),
    })
    .run();
}

function findCopy(db: Pick<Db, "select">, bookId: string, copyId: string) {
  const found = db
    .select({ id: copy.id })
    .from(copy)
    .where(and(eq(copy.id, copyId), eq(copy.bookId, bookId)))
    .get();
  if (!found) throw copyNotFound();
}

export function updateCopy(
  db: Db,
  bookId: string,
  copyId: string,
  input: CopyInput,
) {
  findCopy(db, bookId, copyId);
  assertLocationExists(db, input.locationId);
  if (Object.values(input).some((value) => value !== undefined)) {
    db.update(copy).set(input).where(eq(copy.id, copyId)).run();
  }
}

/**
 * Removes a copy. When it was the book's last reference the book is deleted
 * too; `bookKept` tells whether it is still there, `bookInLibrary` whether it
 * still has a copy or a file.
 */
export async function removeCopy(
  db: Db,
  paths: Paths,
  bookId: string,
  copyId: string,
) {
  const { kept, inLibrary, coverPath } = db.transaction((tx) => {
    findCopy(tx, bookId, copyId);
    if (
      countRows(tx, loan, and(eq(loan.copyId, copyId), isNull(loan.endedOn)))
    ) {
      throw new ApiError(409, "copy_lent", "The copy is lent out");
    }
    tx.delete(copy).where(eq(copy.id, copyId)).run();
    return deleteUnreferencedBook(tx, bookId);
  });
  if (coverPath) await deleteCoverFiles(paths, coverPath);
  return { bookKept: kept, bookInLibrary: inLibrary };
}

/**
 * Synchronous database half of `deleteBookIfUnreferenced`, for callers that
 * combine removing a reference and pruning the book in one transaction. The
 * caller deletes `coverPath` on disk once the transaction commits.
 */
export function deleteUnreferencedBook(
  tx: Pick<DbOrTx, "select" | "delete">,
  bookId: string,
) {
  const referenced = (
    table: typeof copy | typeof bookFile | typeof reading | typeof loan,
  ) => countRows(tx, table, eq(table.bookId, bookId));
  const inLibrary = referenced(copy) > 0 || referenced(bookFile) > 0;
  if (inLibrary || referenced(reading) || referenced(loan)) {
    return { kept: true as const, inLibrary, coverPath: null };
  }
  try {
    const deleted = tx
      .delete(book)
      .where(eq(book.id, bookId))
      .returning({ coverPath: book.coverPath })
      .get();
    return {
      kept: false as const,
      inLibrary,
      coverPath: deleted?.coverPath ?? null,
    };
  } catch (error) {
    if (sqliteErrorCode(error) === "SQLITE_CONSTRAINT_FOREIGNKEY") {
      return { kept: true as const, inLibrary, coverPath: null };
    }
    throw error;
  }
}

/**
 * Deletes a book (with its ISBNs and cover) once nothing refers to it any
 * more: no copies, files, reading records or loan records. Call it after
 * removing any of those. Returns whether the book was kept, and whether it is
 * still in the library, with a copy or a file.
 */
export async function deleteBookIfUnreferenced(
  db: Db,
  paths: Paths,
  bookId: string,
) {
  const { kept, inLibrary, coverPath } = db.transaction((tx) =>
    deleteUnreferencedBook(tx, bookId),
  );
  if (coverPath) await deleteCoverFiles(paths, coverPath);
  return { kept, inLibrary };
}

/** Throws 404 `not_found` unless every one of `bookIds` is a book. */
function assertBooksExist(tx: Pick<DbOrTx, "select">, bookIds: string[]) {
  const found = tx
    .select({ id: book.id })
    .from(book)
    .where(inArray(book.id, bookIds))
    .all();
  if (found.length !== bookIds.length) throw bookNotFound();
}

function assertLocationFound(tx: DbOrTx, locationId: string) {
  const found = tx
    .select({ id: location.id })
    .from(location)
    .where(eq(location.id, locationId))
    .get();
  if (!found) throw new ApiError(404, "not_found", "Location not found");
}

/**
 * Moves the copies of several books to `to` (null: no location), lent copies
 * too, since their location is where they come back to. With `from`, only the
 * copies in that location or one inside it move. `skipped` lists the books
 * that had no such copy, such as one owned only as a file.
 */
export function moveCopies(
  db: Db,
  input: { bookIds: string[]; from?: string; to: string | null },
) {
  const bookIds = unique(input.bookIds);
  return db.transaction((tx) => {
    assertBooksExist(tx, bookIds);
    if (input.from) assertLocationFound(tx, input.from);
    if (input.to) assertLocationFound(tx, input.to);
    const from = input.from
      ? inArray(copy.locationId, locationWithDescendants(tx, input.from))
      : undefined;
    const moved = tx
      .update(copy)
      .set({ locationId: input.to })
      .where(and(inArray(copy.bookId, bookIds), from))
      .returning({ bookId: copy.bookId })
      .all();
    const movedBooks = new Set(moved.map((row) => row.bookId));
    return {
      moved: moved.length,
      skipped: bookIds.filter((id) => !movedBooks.has(id)),
    };
  });
}

/** Gives several books the genre `genreId` (null: none); `changed` counts those whose genre was another. */
export function setGenre(
  db: Db,
  input: { bookIds: string[]; genreId: string | null },
) {
  const bookIds = unique(input.bookIds);
  return db.transaction((tx) => {
    assertBooksExist(tx, bookIds);
    if (input.genreId) {
      const found = tx
        .select({ id: genre.id })
        .from(genre)
        .where(eq(genre.id, input.genreId))
        .get();
      if (!found) throw new ApiError(404, "not_found", "Genre not found");
    }
    const changed = tx
      .update(book)
      .set({ genreId: input.genreId })
      .where(
        and(
          inArray(book.id, bookIds),
          sql`${book.genreId} is not ${input.genreId}`,
        ),
      )
      .returning({ id: book.id })
      .all();
    return { changed: changed.length };
  });
}
