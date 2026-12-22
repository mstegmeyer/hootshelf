// The Library and Book screens' answers from the local copy, equal to what
// GET /books, /books/suggestions, /books/summary and /books/{id} answer for
// the same data. The rules mirror apps/server/src/features/books/;
// the parity tests in library.test.ts compare the two.

import {
  closeMatches,
  facetOf,
  fold,
  latestOf,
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
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { InferRequestType, InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { loadLocations, pathsOf, withDescendants } from "./locations.ts";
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

type Api = ReturnType<typeof createApi>;
type LibraryPage = InferResponseType<Api["books"]["$get"], 200>;
export type LibraryItem = LibraryPage["items"][number];
export type LibraryFacets = InferResponseType<
  Api["books"]["facets"]["$get"],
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
type SeriesBook = NonNullable<BookDetail["series"]>["books"][number];
/** The filters and sort of `GET /books`, without paging. */
export type LibraryQuery = Omit<
  InferRequestType<Api["books"]["$get"]>["query"],
  "cursor" | "limit"
>;

const genreRef = { id: genre.id, key: genre.key, name: genre.name };

const isActiveLend = and(eq(loan.direction, "lent"), isNull(loan.endedOn));

const hasCopy = exists(
  sql`(select 1 from ${copy} where ${copy.bookId} = ${book.id})`,
);
const hasFile = exists(
  sql`(select 1 from ${bookFile} where ${bookFile.bookId} = ${book.id})`,
);
const hasFileOf = (formats: ("epub" | "pdf" | "audio")[]) =>
  exists(
    sql`(select 1 from ${bookFile} where ${bookFile.bookId} = ${book.id} and ${inArray(bookFile.format, formats)})`,
  );
const hasEbook = hasFileOf(["epub", "pdf"]);
const hasAudiobook = hasFileOf(["audio"]);
/** A copy or a file: either puts the book in the Library. */
const ownedBook = or(hasCopy, hasFile);

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");
const contains = (column: SQLWrapper, value: string) =>
  sql`${column} like ${`%${escapeLike(value)}%`} escape '\\'`;

function searchCondition(q: string) {
  const folded = fold(q);
  // A query of nothing but marks folds to "", which would match every book.
  const conditions = [
    folded ? contains(book.foldedSearchText, folded) : sql`0`,
  ];
  // A subquery rather than a join, so the suggestions need none.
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

/** By number in the series, those without one last. */
const seriesOrder = [
  asc(sql`(${book.seriesPosition} is null)`),
  asc(sql`coalesce(${book.seriesPosition}, 0)`),
  asc(book.foldedTitle),
  asc(book.id),
];

const orders = {
  added: [desc(book.createdAt), desc(book.id)],
  title: [asc(book.foldedTitle), asc(book.id)],
  author: [
    asc(sql`(${book.sortAs} = '')`),
    asc(book.foldedSortKey),
    asc(book.foldedTitle),
    asc(book.id),
  ],
};

/** What a Library item is built from (`toLibraryItems`). */
const libraryColumns = {
  id: book.id,
  title: book.title,
  authors: book.authors,
  pageCount: book.pageCount,
  duration: book.duration,
  coverPath: book.coverPath,
  // Correlated with book.id, which only works because of the join below:
  // in a select from one table Drizzle leaves out the table names here.
  ebook: sql`${hasEbook}`.mapWith(Boolean),
  audiobook: sql`${hasAudiobook}`.mapWith(Boolean),
  genre: genreRef,
  seriesId: book.seriesId,
  seriesName: series.name,
  seriesPosition: book.seriesPosition,
};

/** `locationId` of the books with a copy that is in no location. */
const unplaced = "none";

const hasFormat = {
  print: hasCopy,
  ebook: hasEbook,
  audiobook: hasAudiobook,
};

/** What a book of the Library matching `query` fulfils. */
function libraryConditions(
  db: LocalDb,
  userId: string,
  query: LibraryQuery,
  locations: ReturnType<typeof loadLocations>,
) {
  const conditions: (SQL | undefined)[] = [ownedBook];

  const q = query.q?.trim();
  if (q) conditions.push(searchCondition(q));
  if (query.locationId) {
    const here =
      query.locationId === unplaced
        ? isNull(copy.locationId)
        : inArray(
            copy.locationId,
            withDescendants(locations, query.locationId),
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

/** As `GET /books/facets`: the books each value of each filter would show. */
export function libraryFacets(
  db: LocalDb,
  userId: string,
  query: LibraryQuery = {},
): LibraryFacets {
  const locations = loadLocations(db);
  const without = (key: keyof LibraryQuery) =>
    and(
      ...libraryConditions(
        db,
        userId,
        { ...query, [key]: undefined },
        locations,
      ),
    );
  const countOf = (where: SQL | undefined) =>
    db.select({ n: count() }).from(book).where(where).get()?.n ?? 0;
  const facet = (
    key: "genre" | "reading" | "series",
    value: SQL<string | null>,
  ) => {
    const where = without(key);
    const rows = db
      .select({ value, count: count() })
      .from(book)
      // The join makes Drizzle name `value`'s columns with their table.
      .leftJoin(series, eq(series.id, book.seriesId))
      .where(where)
      .groupBy(value)
      .all();
    return facetOf(
      countOf(where),
      rows.flatMap((row) =>
        row.value === null ? [] : [[row.value, row.count] as const],
      ),
    );
  };

  const anywhere = without("locationId");
  const anyFormat = without("format");
  return {
    location: facetOf(
      countOf(anywhere),
      locationCounts(db, anywhere, locations),
    ),
    genre: facet("genre", sql<string>`coalesce(${book.genreId}, 'none')`),
    format: facetOf(
      countOf(anyFormat),
      (["print", "ebook", "audiobook"] as const).map(
        (format) =>
          [format, countOf(and(anyFormat, hasFormat[format]))] as const,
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
function locationCounts(
  db: LocalDb,
  where: SQL | undefined,
  locations: ReturnType<typeof loadLocations>,
) {
  const placed = db
    .selectDistinct({ locationId: copy.locationId, bookId: copy.bookId })
    .from(copy)
    .innerJoin(book, eq(book.id, copy.bookId))
    .where(where)
    .all();
  const parents = new Map(locations.map((row) => [row.id, row.parentId]));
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
 * The books the household owns, filtered and sorted for the Library, all at
 * once. `userId` is whose reading status `reading` filters on and items show.
 */
export function listLibrary(
  db: LocalDb,
  userId: string,
  query: LibraryQuery = {},
): Omit<LibraryPage, "nextCursor"> {
  const locations = loadLocations(db);
  const conditions = libraryConditions(db, userId, query, locations);

  const rows = db
    .select(libraryColumns)
    .from(book)
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(and(...conditions))
    .orderBy(
      ...(query.series && !query.sort
        ? seriesOrder
        : orders[query.sort ?? "added"]),
    )
    .all();

  const items = toLibraryItems(db, userId, rows, locations);
  return { items, total: items.length };
}

/** How many close matches `suggestBooks` gives at most. */
export const maxSuggestions = 5;

/**
 * Books the household owns whose title or authors come close to `q`, for a
 * search with a typo (`closeMatches`), best first. Books the search itself
 * finds are left out, so with a match there is nothing to suggest.
 */
export function suggestBooks(
  db: LocalDb,
  userId: string,
  q: string,
): BookSuggestions {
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
  db: LocalDb,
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
    genre: { id: string; key: string | null; name: string | null } | null;
    seriesId: string | null;
    seriesName: string | null;
    seriesPosition: number | null;
  }[],
  locations = loadLocations(db),
): LibraryItem[] {
  const copies = new Map<string, ReturnType<typeof copiesWithLoans>>();
  for (const c of copiesWithLoans(db)) {
    const own = copies.get(c.bookId);
    if (own) own.push(c);
    else copies.set(c.bookId, [c]);
  }
  const files = new Map<string, LibraryItem["files"]>();
  for (const { bookId, ...file } of db
    .select({
      id: bookFile.id,
      bookId: bookFile.bookId,
      createdAt: bookFile.createdAt,
    })
    .from(bookFile)
    .orderBy(asc(bookFile.format))
    .all()) {
    files.set(bookId, [...(files.get(bookId) ?? []), file]);
  }
  const readings = currentReadings(db, userId);
  const paths = pathsOf(locations);
  return rows.map((row) => {
    const own = copies.get(row.id) ?? [];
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
      files: files.get(row.id) ?? [],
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

/** Figures for the Library header. */
export function librarySummary(db: LocalDb): LibrarySummary {
  const countOf = (table: SQLiteTable, where: SQL | undefined) =>
    db.select({ n: count() }).from(table).where(where).get()?.n ?? 0;
  return {
    books: countOf(book, ownedBook),
    locations: countOf(location, isNull(location.parentId)),
    lentOut: countOf(loan, isActiveLend),
  };
}

/**
 * The book with its copies and files; null where the API answers 404.
 * `userId` is whose reading status the books of its series show; without it
 * they show none, which suits the screens that do not show them.
 */
export function getBook(
  db: LocalDb,
  id: string,
  userId = "",
): BookDetail | null {
  const row = db
    .select({
      book,
      createdByName: member.name,
      genre: genreRef,
      seriesName: series.name,
    })
    .from(book)
    .leftJoin(member, eq(member.id, book.createdBy))
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(eq(book.id, id))
    .get();
  if (!row) return null;
  const identifiers = db
    .select({ isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .where(eq(bookIdentifier.bookId, id))
    .orderBy(asc(bookIdentifier.isbn13))
    .all();
  const copies = copiesWithLoans(db, id);
  const paths = pathsOf(loadLocations(db));
  const files = db
    .select()
    .from(bookFile)
    .where(eq(bookFile.bookId, id))
    .orderBy(asc(bookFile.format))
    .all();
  const tracks = db
    .select({ fileId: audioTrack.fileId, duration: audioTrack.duration })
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
              myStatus: sql<
                SeriesBook["myStatus"]
              >`${currentReadingStatus(userId)}`,
            })
            .from(book)
            .where(eq(book.seriesId, b.seriesId))
            .orderBy(...seriesOrder)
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
    copies: copies.map((c) => ({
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
    })),
    files: files.map((f) => {
      const own = tracks.filter((t) => t.fileId === f.id);
      return {
        id: f.id,
        format: f.format,
        size: f.size,
        // As the server's `fileUrl`: an audiobook is fetched by its tracks.
        url: f.format === "audio" ? null : `/api/v1/files/${f.id}`,
        path: f.path,
        isProtected: f.isProtected,
        // Only the server can see whether the file is still in its library
        // folder; the phone shows every file as present.
        missing: false,
        duration:
          f.format === "audio"
            ? own.reduce((sum, t) => sum + t.duration, 0)
            : null,
        tracks: f.format === "audio" ? own.length : null,
        createdAt: f.createdAt,
      };
    }),
  };
}

/** Same addresses as the server's, relative to it. */
export const coverUrls = (bookId: string, coverPath: string | null) =>
  coverPath
    ? {
        coverUrl: `/api/v1/books/${bookId}/cover?v=${coverPath}`,
        thumbnailUrl: `/api/v1/books/${bookId}/cover?size=thumb&v=${coverPath}`,
      }
    : { coverUrl: null, thumbnailUrl: null };

/** Copies (of one book, or all) with the person each is lent to now. */
function copiesWithLoans(db: LocalDb, bookId?: string) {
  return db
    .select({
      id: copy.id,
      bookId: copy.bookId,
      locationId: copy.locationId,
      format: copy.format,
      note: copy.note,
      contactName: contact.name,
      lentSince: loan.startedOn,
    })
    .from(copy)
    .leftJoin(loan, and(eq(loan.copyId, copy.id), isActiveLend))
    .leftJoin(contact, eq(contact.id, loan.contactId))
    .where(bookId === undefined ? undefined : eq(copy.bookId, bookId))
    .orderBy(asc(copy.createdAt), asc(copy.id))
    .all();
}

/** The user's latest reading of each book, with its latest entry. */
function currentReadings(db: LocalDb, userId: string) {
  const readings = db
    .select({
      id: reading.id,
      bookId: reading.bookId,
      status: reading.status,
      pageCount: book.pageCount,
      duration: book.duration,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(eq(reading.userId, userId))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all();
  const entries = db
    .select({
      readingId: readingProgress.readingId,
      date: readingProgress.date,
      page: readingProgress.page,
      time: readingProgress.time,
    })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .where(eq(reading.userId, userId))
    .all();
  const entriesOf = new Map<string, typeof entries>();
  for (const entry of entries) {
    const own = entriesOf.get(entry.readingId);
    if (own) own.push(entry);
    else entriesOf.set(entry.readingId, [entry]);
  }
  const latest = new Map<
    string,
    {
      status: (typeof readings)[number]["status"];
      page: number | null;
      time: number | null;
    }
  >();
  for (const row of readings) {
    if (latest.has(row.bookId)) continue;
    const last = latestOf(entriesOf.get(row.id) ?? [], row);
    latest.set(row.bookId, {
      status: row.status,
      page: last?.page ?? null,
      time: last?.time ?? null,
    });
  }
  return latest;
}
