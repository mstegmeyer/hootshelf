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
  countDistinct,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  not,
  notInArray,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import {
  type LocationSource,
  loadLocations,
  pathsOf,
  withDescendants,
} from "./locations.ts";
import type { Database, TableWith } from "./tables.ts";

export type ReadingStatus = "want" | "reading" | "read" | "abandoned";
type FileFormat = "epub" | "pdf" | "audio";

/** The tables of the server or the phone. */
export type LibrarySource = LocationSource & {
  /** The people of the household: `user` on the server, `member` on the phone. */
  person: TableWith<string, { id: string; name: string }>;
  book: TableWith<
    "book",
    {
      id: string;
      title: string;
      subtitle: string | null;
      authors: string[];
      narrators: string[];
      sortAs: string;
      foldedTitle: string;
      foldedSortKey: string;
      foldedSearchText: string;
      description: string | null;
      pageCount: number | null;
      duration: number | null;
      publishedYear: number | null;
      language: string | null;
      coverPath: string | null;
      coverTone: string | null;
      sources: string[];
      genreId: string | null;
      seriesId: string | null;
      seriesPosition: number | null;
      createdAt: number;
      createdBy: string | null;
    }
  >;
  bookIdentifier: TableWith<
    "book_identifier",
    { bookId: string; isbn13: string }
  >;
  genre: TableWith<
    "genre",
    { id: string; key: string | null; name: string | null }
  >;
  series: TableWith<"series", { id: string; name: string; foldedName: string }>;
  copy: TableWith<
    "copy",
    {
      id: string;
      bookId: string;
      locationId: string | null;
      format: "paperback" | "hardcover" | "other" | null;
      note: string | null;
      createdAt: number;
    }
  >;
  bookFile: TableWith<
    "book_file",
    {
      id: string;
      bookId: string;
      format: FileFormat;
      path: string;
      size: number;
      isProtected: boolean;
      createdAt: number;
    }
  >;
  audioTrack: TableWith<
    "audio_track",
    { fileId: string; path: string; duration: number }
  >;
  contact: TableWith<"contact", { id: string; name: string }>;
  loan: TableWith<
    "loan",
    {
      id: string;
      direction: "lent" | "borrowed";
      bookId: string;
      copyId: string | null;
      contactId: string;
      startedOn: string;
      endedOn: string | null;
      dueOn: string | null;
    }
  >;
  reading: TableWith<
    "reading",
    {
      id: string;
      userId: string;
      bookId: string;
      status: ReadingStatus;
      wantOrder: number | null;
      createdAt: number;
    }
  >;
  readingProgress: TableWith<
    "reading_progress",
    {
      readingId: string;
      date: string;
      page: number | null;
      time: number | null;
    }
  >;
};

/** The search and filters of the Library. */
export type LibraryFilters = {
  q?: string;
  /** A location's id, or "none" for books with a copy that is in no location. */
  locationId?: string;
  availability?: "shelf" | "lent";
  format?: "print" | "ebook" | "audiobook";
  reading?: ReadingStatus | "none";
  /** A genre's id, or "none" for books without one. */
  genre?: string;
  /** A series's id. */
  series?: string;
  /** A narrator's name, as written. */
  narrator?: string;
  /** What the books do not have. */
  missing?: "cover" | "isbn";
  /** Books to leave out; the phone has some that are about to go. */
  without?: readonly string[];
};

const hasCopy = ({ book, copy }: LibrarySource) =>
  exists(sql`(select 1 from ${copy} where ${copy.bookId} = ${book.id})`);

/** Whether the book has a file, of one of `formats` when given. */
const hasFile = ({ book, bookFile }: LibrarySource, formats?: FileFormat[]) =>
  exists(
    sql`(select 1 from ${bookFile} where ${and(
      eq(bookFile.bookId, book.id),
      formats && inArray(bookFile.format, formats),
    )})`,
  );

export const hasFormat = (source: LibrarySource) => ({
  print: hasCopy(source),
  ebook: hasFile(source, ["epub", "pdf"]),
  audiobook: hasFile(source, ["audio"]),
});

/** A copy or a file: either puts the book in the Library. */
export const ownedBook = (source: LibrarySource) =>
  or(hasCopy(source), hasFile(source));

const isActiveLend = ({ loan }: LibrarySource) =>
  and(eq(loan.direction, "lent"), isNull(loan.endedOn));

export const hasUnlentCopy = (db: Database, source: LibrarySource) => {
  const { book, copy, loan } = source;
  return exists(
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
                .where(and(eq(loan.copyId, copy.id), isActiveLend(source))),
            ),
          ),
        ),
      ),
  );
};

export const currentReadingStatus = (
  { book, reading }: LibrarySource,
  userId: string,
) =>
  sql`(select ${reading.status} from ${reading} where ${reading.userId} = ${userId} and ${reading.bookId} = ${book.id} order by ${reading.createdAt} desc, ${reading.id} desc limit 1)`;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

const contains = (column: SQLWrapper, value: string) =>
  sql`${column} like ${`%${escapeLike(value)}%`} escape '\\'`;

/** The books a search for `q` finds. */
export function searchCondition(
  { book, bookIdentifier, series }: LibrarySource,
  q: string,
) {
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

/** `locationId` of the books with a copy that is in no location. */
const unplaced = "none";

/** What a book fulfils to match each of `filters`. */
function filterConditions(
  db: Database,
  source: LibrarySource,
  userId: string,
  filters: LibraryFilters,
) {
  const { book, bookIdentifier, copy } = source;
  const conditions: { [Filter in keyof LibraryFilters]: SQL } = {};

  const q = filters.q?.trim();
  if (q) conditions.q = searchCondition(source, q);
  if (filters.locationId) {
    const here =
      filters.locationId === unplaced
        ? isNull(copy.locationId)
        : inArray(
            copy.locationId,
            withDescendants(loadLocations(db, source), filters.locationId),
          );
    conditions.locationId = exists(
      db
        .select({ id: copy.id })
        .from(copy)
        .where(and(eq(copy.bookId, book.id), here)),
    );
  }
  // As an item's `availability`: lent when it has copies and every one is
  // lent out, on the shelf otherwise (also with no copy, owned as a file).
  const unlentCopy = hasUnlentCopy(db, source);
  if (filters.availability === "lent") {
    conditions.availability = and(hasCopy(source), not(unlentCopy));
  } else if (filters.availability === "shelf") {
    conditions.availability = or(unlentCopy, not(hasCopy(source)));
  }
  if (filters.format) conditions.format = hasFormat(source)[filters.format];
  const status = currentReadingStatus(source, userId);
  if (filters.reading === "none") {
    conditions.reading = sql`${status} is null`;
  } else if (filters.reading) {
    conditions.reading = sql`${status} = ${filters.reading}`;
  }
  if (filters.genre === "none") conditions.genre = isNull(book.genreId);
  else if (filters.genre) conditions.genre = eq(book.genreId, filters.genre);
  if (filters.series) conditions.series = eq(book.seriesId, filters.series);
  if (filters.narrator) {
    conditions.narrator = exists(
      sql`(select 1 from json_each(${book.narrators}) where value = ${filters.narrator})`,
    );
  }
  if (filters.without?.length) {
    conditions.without = notInArray(book.id, [...filters.without]);
  }
  if (filters.missing === "cover") conditions.missing = isNull(book.coverPath);
  else if (filters.missing === "isbn") {
    conditions.missing = not(
      exists(
        sql`(select 1 from ${bookIdentifier} where ${bookIdentifier.bookId} = ${book.id})`,
      ),
    );
  }
  return conditions;
}

/** The books the household owns that match `filters`. */
export const libraryWhere = (
  db: Database,
  source: LibrarySource,
  userId: string,
  filters: LibraryFilters,
) =>
  and(
    ownedBook(source),
    ...Object.values(filterConditions(db, source, userId, filters)),
  );

const countRows = (db: Database, table: SQLiteTable, where: SQL | undefined) =>
  db.select({ n: count() }).from(table).where(where).get()?.n ?? 0;

/**
 * How many books each value of each filter would show, with the search and
 * the other filters applied: what the Library offers to choose from.
 */
export function libraryFacets(
  db: Database,
  source: LibrarySource,
  userId: string,
  filters: LibraryFilters,
) {
  const { book, series } = source;
  const conditions = filterConditions(db, source, userId, filters);
  const without = (filter: keyof LibraryFilters) =>
    and(
      ownedBook(source),
      ...Object.values({ ...conditions, [filter]: undefined }),
    );
  const facet = (
    filter: "genre" | "reading" | "series",
    value: SQL<string | null>,
  ) => {
    const where = without(filter);
    const rows = db
      .select({ value, count: count() })
      .from(book)
      // The join makes Drizzle name `value`'s columns with their table.
      .leftJoin(series, eq(series.id, book.seriesId))
      .where(where)
      .groupBy(value)
      .all();
    return facetOf(
      countRows(db, book, where),
      rows.flatMap((row) =>
        row.value === null ? [] : [[row.value, row.count] as const],
      ),
    );
  };

  // A row per book and name, since a narrator is no row of its own.
  const narratorCounts = (where: SQL | undefined) =>
    db
      .select({
        value: sql<string>`narrator.value`,
        count: countDistinct(book.id),
      })
      .from(book)
      .innerJoin(sql`json_each(${book.narrators}) as narrator`, sql`1`)
      .where(where)
      .groupBy(sql`narrator.value`)
      .all()
      .map((row) => [row.value, row.count] as const);

  const anyNarrator = without("narrator");
  const anywhere = without("locationId");
  const anyFormat = without("format");
  return {
    location: facetOf(
      countRows(db, book, anywhere),
      locationCounts(db, source, anywhere),
    ),
    genre: facet("genre", sql`coalesce(${book.genreId}, 'none')`),
    format: facetOf(
      countRows(db, book, anyFormat),
      Object.entries(hasFormat(source)).map(
        ([format, has]) =>
          [format, countRows(db, book, and(anyFormat, has))] as const,
      ),
    ),
    reading: facet(
      "reading",
      sql`coalesce(${currentReadingStatus(source, userId)}, 'none')`,
    ),
    series: facet("series", sql`${book.seriesId}`),
    narrator: facetOf(
      countRows(db, book, anyNarrator),
      narratorCounts(anyNarrator),
    ),
  };
}

/** Books per location, those inside it included, and `unplaced` ones. */
function locationCounts(
  db: Database,
  source: LibrarySource,
  where: SQL | undefined,
) {
  const { book, copy } = source;
  const placed = db
    .select({ locationId: copy.locationId, bookId: copy.bookId })
    .from(copy)
    .innerJoin(book, eq(book.id, copy.bookId))
    .where(where)
    .all();
  const parents = new Map(
    loadLocations(db, source).map((row) => [row.id, row.parentId]),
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

/** Figures for the Library header. */
export function librarySummary(db: Database, source: LibrarySource) {
  const { book, loan, location } = source;
  return {
    books: countRows(db, book, ownedBook(source)),
    known: countRows(db, book, undefined),
    locations: countRows(db, location, isNull(location.parentId)),
    lentOut: countRows(db, loan, isActiveLend(source)),
  };
}

export type LibrarySort = "added" | "title" | "author";

/** What books are sorted by; the server's cursors hold the last row's values. */
export const sortKeys = ({ book }: LibrarySource) => ({
  id: book.id,
  createdAt: book.createdAt,
  foldedTitle: book.foldedTitle,
  foldedSortKey: book.foldedSortKey,
  // Parenthesised because the server appends comparisons to them.
  withoutAuthor: sql<number>`(${book.sortAs} = '')`,
  withoutPosition: sql<number>`(${book.seriesPosition} is null)`,
  position: sql<number>`coalesce(${book.seriesPosition}, 0)`,
});

export type SortKey = keyof ReturnType<typeof sortKeys>;
export type Sort = { dir: "asc" | "desc"; keys: SortKey[] };

export const sorts: Record<LibrarySort | "series", Sort> = {
  added: { dir: "desc", keys: ["createdAt", "id"] },
  title: { dir: "asc", keys: ["foldedTitle", "id"] },
  author: {
    dir: "asc",
    keys: ["withoutAuthor", "foldedSortKey", "foldedTitle", "id"],
  },
  // By number in the series, those without one last.
  series: {
    dir: "asc",
    keys: ["withoutPosition", "position", "foldedTitle", "id"],
  },
};

/** The sort `query` asks for: a series is in its own order unless `sort` is given. */
export const librarySort = (query: { series?: string; sort?: LibrarySort }) =>
  sorts[query.sort ?? (query.series ? "series" : "added")];

export function orderBy(source: LibrarySource, { dir, keys }: Sort) {
  const columns = sortKeys(source);
  return keys.map((key) => (dir === "asc" ? asc : desc)(columns[key]));
}

/**
 * What a Library item is built from (`libraryItems`), for a select that joins
 * the book's genre and series.
 */
export const libraryColumns = (source: LibrarySource) => {
  const { book, genre, series } = source;
  const { ebook, audiobook } = hasFormat(source);
  return {
    id: book.id,
    title: book.title,
    authors: book.authors,
    language: book.language,
    pageCount: book.pageCount,
    duration: book.duration,
    coverPath: book.coverPath,
    coverTone: book.coverTone,
    ebook: ebook.mapWith(Boolean),
    audiobook: audiobook.mapWith(Boolean),
    genre: { id: genre.id, key: genre.key, name: genre.name },
    seriesId: book.seriesId,
    seriesName: series.name,
    seriesPosition: book.seriesPosition,
  };
};

type LibraryRow = {
  id: string;
  title: string;
  authors: string[];
  language: string | null;
  pageCount: number | null;
  duration: number | null;
  coverPath: string | null;
  coverTone: string | null;
  ebook: boolean;
  audiobook: boolean;
  genre: { id: string; key: string | null; name: string | null } | null;
  seriesId: string | null;
  seriesName: string | null;
  seriesPosition: number | null;
};

export function groupBy<Row>(rows: Row[], keyOf: (row: Row) => string) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const group = groups.get(keyOf(row));
    if (group) group.push(row);
    else groups.set(keyOf(row), [row]);
  }
  return groups;
}

/**
 * The Library's items of `rows`, with `userId`'s reading. What belongs to the
 * books is read by their ids, or for every book with `wholeTables`, as a list
 * of any length needs: some SQLite builds take no more than 999 parameters.
 */
export function libraryItems(
  db: Database,
  source: LibrarySource,
  userId: string,
  rows: LibraryRow[],
  { wholeTables = false } = {},
) {
  if (rows.length === 0) return [];
  const { bookFile, bookIdentifier, reading, readingProgress } = source;
  const ids = wholeTables ? undefined : rows.map((row) => row.id);
  const ofRows = (bookId: SQLiteColumn) => ids && inArray(bookId, ids);

  const copies = groupBy(copiesWithLoans(db, source, ids), (c) => c.bookId);
  const identifiers = groupBy(
    db
      .select({
        bookId: bookIdentifier.bookId,
        isbn13: bookIdentifier.isbn13,
      })
      .from(bookIdentifier)
      .where(ofRows(bookIdentifier.bookId))
      .orderBy(asc(bookIdentifier.isbn13))
      .all(),
    (row) => row.bookId,
  );
  const files = groupBy(
    db
      .select({
        id: bookFile.id,
        bookId: bookFile.bookId,
        createdAt: bookFile.createdAt,
      })
      .from(bookFile)
      .where(ofRows(bookFile.bookId))
      .orderBy(asc(bookFile.format))
      .all(),
    (file) => file.bookId,
  );
  const mine = and(eq(reading.userId, userId), ofRows(reading.bookId));
  const readings = groupBy(
    db
      .select({
        id: reading.id,
        bookId: reading.bookId,
        status: reading.status,
      })
      .from(reading)
      .where(mine)
      .orderBy(desc(reading.createdAt), desc(reading.id))
      .all(),
    (row) => row.bookId,
  );
  const entries = groupBy(
    db
      .select({
        readingId: readingProgress.readingId,
        date: readingProgress.date,
        page: readingProgress.page,
        time: readingProgress.time,
      })
      .from(readingProgress)
      .innerJoin(reading, eq(reading.id, readingProgress.readingId))
      .where(mine)
      .all(),
    (entry) => entry.readingId,
  );
  const paths = pathsOf(loadLocations(db, source));

  return rows.map((row) => {
    const own = copies.get(row.id) ?? [];
    const available = own.find((c) => c.contactName === null);
    const current = readings.get(row.id)?.[0];
    const latest = current && latestOf(entries.get(current.id) ?? [], row);
    const share = latest ? shareOf(latest, row) : null;
    return {
      id: row.id,
      title: row.title,
      authors: row.authors,
      language: row.language,
      isbns: (identifiers.get(row.id) ?? []).map(({ isbn13 }) => isbn13),
      pageCount: row.pageCount,
      duration: row.duration,
      ...coverUrls(row.id, row.coverPath, row.coverTone),
      copyCount: own.length,
      copyIds: own.map((c) => c.id),
      files: (files.get(row.id) ?? []).map(({ id, createdAt }) => ({
        id,
        createdAt,
      })),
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
      hasLentCopy: own.some((c) => c.contactName !== null),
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

/** How many close matches `suggestBooks` gives at most. */
export const maxSuggestions = 5;

/**
 * Books the household owns whose title or authors come close to `q`, for a
 * search with a typo (`closeMatches`), best first. Books the search itself
 * finds are left out, so with a match there is nothing to suggest.
 */
export function suggestBooks(
  db: Database,
  source: LibrarySource,
  userId: string,
  q: string,
) {
  const { book, genre, series } = source;
  const query = q.trim();
  if (!query) return { items: [] };
  const found = searchCondition(source, query);
  const entries = db
    .select({ id: book.id, text: book.foldedSearchText })
    .from(book)
    .where(and(ownedBook(source), found && not(found)))
    .all();
  const ids = closeMatches(query, entries, maxSuggestions);

  const rows = db
    .select(libraryColumns(source))
    .from(book)
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(inArray(book.id, ids))
    .all();
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ranked = ids.flatMap((id) => byId.get(id) ?? []);
  return { items: libraryItems(db, source, userId, ranked) };
}

/**
 * Where the API serves a book's cover, relative to the server. The address ends
 * with the cover's tone, so that an app can show it before the picture is there.
 */
export function coverUrls(
  bookId: string,
  coverPath: string | null,
  coverTone: string | null,
) {
  if (!coverPath) return { coverUrl: null, thumbnailUrl: null };
  const cover = `/api/v1/books/${bookId}/cover`;
  const version = `v=${coverPath}${coverTone ? `&c=${coverTone.slice(1)}` : ""}`;
  return {
    coverUrl: `${cover}?${version}`,
    thumbnailUrl: `${cover}?size=thumb&${version}`,
  };
}

/**
 * Copies (of these books, given by their ids or a select of them, or all) with
 * the person each is lent to now.
 */
export function copiesWithLoans(
  db: Database,
  source: LibrarySource,
  bookIds?: string[] | SQLWrapper,
) {
  const { contact, copy, loan } = source;
  return db
    .select({
      id: copy.id,
      bookId: copy.bookId,
      locationId: copy.locationId,
      format: copy.format,
      note: copy.note,
      loanId: loan.id,
      contactName: contact.name,
      lentSince: loan.startedOn,
      dueOn: loan.dueOn,
    })
    .from(copy)
    .leftJoin(loan, and(eq(loan.copyId, copy.id), isActiveLend(source)))
    .leftJoin(contact, eq(contact.id, loan.contactId))
    .where(bookIds && inArray(copy.bookId, bookIds))
    .orderBy(asc(copy.createdAt), asc(copy.id))
    .all();
}
