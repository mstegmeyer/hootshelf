import {
  averageRating,
  daysPassed,
  goalProgress,
  loggedFormat,
  type ReadFormat,
  readFormats,
  shareOf,
} from "@hootshelf/core";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  like,
  type SQL,
} from "drizzle-orm";
import type { ReadingStatus } from "./library.ts";
import type { Database, TableWith } from "./tables.ts";

/** What the server and the phone each bring: their tables, and what differs between them. */
export type StatisticsSource = {
  /** The people of the household: `user` on the server, `member` on the phone. */
  person: TableWith<string, { id: string; name: string }>;
  book: TableWith<
    "book",
    {
      id: string;
      title: string;
      authors: string[];
      narrators: string[];
      coverPath: string | null;
      coverTone: string | null;
      genreId: string | null;
      pageCount: number | null;
      duration: number | null;
    }
  >;
  genre: TableWith<
    "genre",
    { id: string; key: string | null; name: string | null }
  >;
  reading: TableWith<
    "reading",
    {
      id: string;
      userId: string;
      bookId: string;
      status: ReadingStatus;
      startedOn: string | null;
      endedOn: string | null;
      rating: number | null;
      format: ReadFormat | null;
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
  readingGoal: TableWith<
    "reading_goal",
    {
      userId: string;
      year: number;
      books: number | null;
      pages: number | null;
    }
  >;
  /** Whether the household owns the book of the `reading` row. */
  owned: SQL;
  /** Whether an audiobook is the only form of the book of the `reading` row. */
  audiobookOnly: SQL;
  /** The latest progress entry of the `reading` row, all null without one. */
  latestEntry: {
    page: SQL<number | null>;
    time: SQL<number | null>;
    automatic: SQL<boolean>;
  };
  thumbnailUrl: (
    bookId: string,
    coverPath: string | null,
    coverTone: string | null,
  ) => string | null;
};

type GenreRef = { id: string; key: string | null; name: string | null };

/** Everyone in the household, for choosing whose statistics to show. */
export function listMembers(db: Database, { person }: StatisticsSource) {
  return db
    .select({ id: person.id, name: person.name })
    .from(person)
    .orderBy(asc(person.name), asc(person.id))
    .all();
}

type Unit = "pages" | "time";

/**
 * What was read or listened to per date and read-through. Each progress entry counts its
 * stretch in its own unit, from where the previous entry of the same
 * read-through left off (the first from the start); a dated finished read
 * without entries counts the whole book on the finish date. One that was
 * listened to counts as time, or nothing when the length is not known; others
 * count in pages when the book has both totals, unless an audiobook is its
 * only form. Entries without a share count nothing and are not the previous
 * entry.
 */
function reachedByDate(
  entries: {
    readingId: string;
    date: string;
    page: number | null;
    time: number | null;
    pageCount: number | null;
    duration: number | null;
  }[],
  reads: {
    id: string;
    endedOn: string | null;
    pageCount: number | null;
    duration: number | null;
    format: ReadFormat | null;
    audiobookOnly: boolean;
  }[],
) {
  const reached: {
    readingId: string;
    date: string;
    unit: Unit;
    n: number;
  }[] = [];
  const withShare = entries
    .map((entry) => ({ entry, share: shareOf(entry, entry) }))
    .filter(
      (item): item is { entry: (typeof entries)[number]; share: number } =>
        item.share !== null,
    )
    .sort(
      (a, b) =>
        a.entry.readingId.localeCompare(b.entry.readingId) ||
        a.entry.date.localeCompare(b.entry.date) ||
        a.share - b.share ||
        (a.entry.page ?? 0) - (b.entry.page ?? 0) ||
        (a.entry.time ?? 0) - (b.entry.time ?? 0),
    );
  // Finishing stores the last page as an entry, before anyone says that the
  // book was listened to: alone, it is no reading of pages.
  const heardUntil = new Map(
    reads
      .filter(({ format }) => format === "audiobook")
      .map(({ id, endedOn }) => [id, endedOn]),
  );
  const isStoredEnd = ({ entry, share }: (typeof withShare)[number]) =>
    share === 1 &&
    entry.page !== null &&
    heardUntil.get(entry.readingId) === entry.date;
  const withOthers = new Set(
    withShare
      .filter((item) => !isStoredEnd(item))
      .map(({ entry }) => entry.readingId),
  );
  const logged = withShare.filter(
    (item) => !isStoredEnd(item) || withOthers.has(item.entry.readingId),
  );
  let previous = { readingId: "", share: 0 };
  for (const { entry, share } of logged) {
    const from = previous.readingId === entry.readingId ? previous.share : 0;
    const [unit, total, value] =
      entry.page !== null
        ? (["pages", entry.pageCount, entry.page] as const)
        : (["time", entry.duration, entry.time] as const);
    const done = Math.min(value ?? 0, total ?? 0);
    reached.push({
      readingId: entry.readingId,
      date: entry.date,
      unit,
      n: Math.max(0, done - Math.round(from * (total ?? 0))),
    });
    previous = { readingId: entry.readingId, share };
  }
  const withEntries = new Set(logged.map(({ entry }) => entry.readingId));
  for (const read of reads) {
    if (!read.endedOn || withEntries.has(read.id)) continue;
    const wasHeard =
      read.format === "audiobook" || (read.audiobookOnly && read.duration);
    if (read.pageCount && !wasHeard) {
      reached.push({
        readingId: read.id,
        date: read.endedOn,
        unit: "pages",
        n: read.pageCount,
      });
    } else if (read.duration) {
      reached.push({
        readingId: read.id,
        date: read.endedOn,
        unit: "time",
        n: read.duration,
      });
    }
  }
  return reached;
}

const yearOf = (date: string) => Number(date.slice(0, 4));
/** How the days of a year, or of its month from 1 to 12, begin. */
const datePrefix = (year: number, month?: number) =>
  `${String(year).padStart(4, "0")}-${month === undefined ? "" : `${String(month).padStart(2, "0")}-`}`;
const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;

function perMonth(values: { date: string; n: number }[], year: number) {
  const months = Array<number>(12).fill(0);
  for (const { date, n } of values) {
    if (yearOf(date) === year)
      months[monthOf(date)] = (months[monthOf(date)] ?? 0) + n;
  }
  return months;
}

/** Books per genre, most first, equal counts by genre id; books without a genre last. */
function perGenre(reads: { genre: GenreRef | null }[]) {
  const counts = new Map<
    string | null,
    { genre: GenreRef | null; books: number }
  >();
  for (const read of reads) {
    const id = read.genre?.id ?? null;
    const entry = counts.get(id) ?? { genre: read.genre, books: 0 };
    entry.books++;
    counts.set(id, entry);
  }
  return [...counts.values()].sort(
    (a, b) =>
      Number(a.genre === null) - Number(b.genre === null) ||
      b.books - a.books ||
      (a.genre?.id ?? "").localeCompare(b.genre?.id ?? ""),
  );
}

/** Books per format in the order of `readFormats`, those without one last. */
function perFormat(reads: { format: ReadFormat | null }[]) {
  return [...readFormats, null]
    .map((format) => ({
      format,
      books: reads.filter((read) => read.format === format).length,
    }))
    .filter((entry) => entry.books > 0);
}

function isMember(db: Database, { person }: StatisticsSource, userId: string) {
  return db
    .select({ id: person.id })
    .from(person)
    .where(eq(person.id, userId))
    .get();
}

/** The finished read-throughs of one user or the household, with what the figures need. */
function finishedBooks(
  db: Database,
  source: StatisticsSource,
  userId: string | undefined,
) {
  const { book, genre, reading } = source;
  return db
    .select({
      id: reading.id,
      userId: reading.userId,
      endedOn: reading.endedOn,
      rating: reading.rating,
      format: reading.format,
      pageCount: book.pageCount,
      duration: book.duration,
      audiobookOnly: source.audiobookOnly.mapWith(Boolean),
      inLibrary: source.owned.mapWith(Boolean),
      genre: { id: genre.id, key: genre.key, name: genre.name },
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .leftJoin(genre, eq(genre.id, book.genreId))
    .where(
      and(
        userId ? eq(reading.userId, userId) : undefined,
        eq(reading.status, "read"),
      ),
    )
    .all();
}

/** The progress entries of one user or the household. */
function progressEntries(
  db: Database,
  source: StatisticsSource,
  userId: string | undefined,
) {
  const { book, reading, readingProgress } = source;
  return db
    .select({
      readingId: readingProgress.readingId,
      userId: reading.userId,
      date: readingProgress.date,
      page: readingProgress.page,
      time: readingProgress.time,
      pageCount: book.pageCount,
      duration: book.duration,
    })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(userId ? eq(reading.userId, userId) : undefined)
    .all();
}

/** Finished reads as the lists show them: whose, and of which book. */
function finishedReads(
  db: Database,
  source: StatisticsSource,
  ...conditions: (SQL | undefined)[]
) {
  const { person, book, reading } = source;
  return db
    .select({
      readingId: reading.id,
      userId: person.id,
      userName: person.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
      pageCount: book.pageCount,
      duration: book.duration,
      endedOn: reading.endedOn,
      format: reading.format,
      rating: reading.rating,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .innerJoin(person, eq(person.id, reading.userId))
    .where(and(eq(reading.status, "read"), ...conditions))
    .orderBy(desc(reading.endedOn), asc(book.title), asc(reading.id))
    .all()
    .map((row) => ({
      readingId: row.readingId,
      user: { id: row.userId, name: row.userName },
      book: {
        ...listedBook(source, row),
        pageCount: row.pageCount,
        duration: row.duration,
      },
      endedOn: row.endedOn,
      format: row.format,
      rating: row.rating,
    }));
}

const listedBook = (
  source: StatisticsSource,
  row: {
    bookId: string;
    title: string;
    authors: string[];
    coverPath: string | null;
    coverTone: string | null;
  },
) => ({
  id: row.bookId,
  title: row.title,
  authors: row.authors,
  thumbnailUrl: source.thumbnailUrl(row.bookId, row.coverPath, row.coverTone),
});

/** What `finishedIn` takes as `genreId` for the books without a genre. */
export const noGenre = "none";

/** What `finishedIn` takes as `format` for the reads without one. */
export const noFormat = "none";

/**
 * The read-throughs behind one bar of `booksPerMonth`, `booksPerYear`,
 * `byGenre` or `byFormat`: finished, with `endedOn` in `year`, and in `month`
 * (1 to 12), of a book of `genreId` and in `format` where these are given, of
 * one user or of the whole household when `userId` is missing (a book read by
 * two people is there once per reader); null for an unknown user. Newest
 * `endedOn` first.
 */
export function finishedIn(
  db: Database,
  source: StatisticsSource,
  {
    userId,
    year,
    month,
    genreId,
    format,
  }: {
    userId?: string;
    year: number;
    month?: number;
    genreId?: string;
    format?: ReadFormat | typeof noFormat;
  },
) {
  if (userId && !isMember(db, source, userId)) return null;
  const { book, reading } = source;
  return finishedReads(
    db,
    source,
    userId ? eq(reading.userId, userId) : undefined,
    like(reading.endedOn, `${datePrefix(year, month)}%`),
    genreId === undefined
      ? undefined
      : genreId === noGenre
        ? isNull(book.genreId)
        : eq(book.genreId, genreId),
    format === undefined
      ? undefined
      : format === noFormat
        ? isNull(reading.format)
        : eq(reading.format, format),
  ).map((read) => ({ ...read, endedOn: read.endedOn ?? "" }));
}

/** The read-throughs that `undated` counts, by title; null for an unknown user. */
export function finishedUndated(
  db: Database,
  source: StatisticsSource,
  userId: string | undefined,
) {
  if (userId && !isMember(db, source, userId)) return null;
  const { reading } = source;
  return finishedReads(
    db,
    source,
    userId ? eq(reading.userId, userId) : undefined,
    isNull(reading.endedOn),
  ).map(({ endedOn: _, ...read }) => read);
}

/** What each read-through adds to the bars of `unit` on the days that begin with `prefix`. */
function amountPerRead(
  reached: ReturnType<typeof reachedByDate>,
  unit: Unit,
  prefix: string,
) {
  const amounts = new Map<string, number>();
  for (const day of reached) {
    if (day.unit !== unit || !day.date.startsWith(prefix) || day.n === 0)
      continue;
    amounts.set(day.readingId, (amounts.get(day.readingId) ?? 0) + day.n);
  }
  return amounts;
}

/** The read-throughs that `times` has milliseconds for, most first. */
function listenedReads(
  db: Database,
  source: StatisticsSource,
  times: Map<string, number>,
) {
  const { person, book, reading } = source;
  return db
    .select({
      readingId: reading.id,
      userId: person.id,
      userName: person.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      narrators: book.narrators,
      duration: book.duration,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
      status: reading.status,
      startedOn: reading.startedOn,
      endedOn: reading.endedOn,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .innerJoin(person, eq(person.id, reading.userId))
    .where(inArray(reading.id, [...times.keys()]))
    .orderBy(asc(book.title), asc(reading.id))
    .all()
    .map((row) => ({
      readingId: row.readingId,
      user: { id: row.userId, name: row.userName },
      book: {
        ...listedBook(source, row),
        narrators: row.narrators,
        duration: row.duration,
      },
      status: row.status,
      startedOn: row.startedOn,
      endedOn: row.endedOn,
      time: times.get(row.readingId) ?? 0,
    }))
    .sort((a, b) => b.time - a.time);
}

/**
 * The books behind one bar of `pagesPerMonth` or `timePerMonth`, finished or
 * not, each with its part of the bar in pages or milliseconds, most first; in
 * the household once per reader. Null for an unknown user. A read that is not
 * finished has no stored format yet, so it shows what its latest entry proves;
 * reads that differ leave their item without one.
 */
export function readInMonth(
  db: Database,
  source: StatisticsSource,
  {
    userId,
    year,
    month,
    unit,
  }: { userId?: string; year: number; month: number; unit: Unit },
) {
  if (userId && !isMember(db, source, userId)) return null;
  const { person, book, reading } = source;
  const amounts = amountPerRead(
    reachedByDate(
      progressEntries(db, source, userId),
      finishedBooks(db, source, userId),
    ),
    unit,
    datePrefix(year, month),
  );
  const rows = db
    .select({
      readingId: reading.id,
      userId: person.id,
      userName: person.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
      status: reading.status,
      format: reading.format,
      ...source.latestEntry,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .innerJoin(person, eq(person.id, reading.userId))
    .where(inArray(reading.id, [...amounts.keys()]))
    .orderBy(asc(book.title), asc(book.id), asc(person.id))
    .all();
  const items = new Map<
    string,
    {
      user: { id: string; name: string };
      book: ReturnType<typeof listedBook>;
      format: ReadFormat | null;
      amount: number;
    }
  >();
  for (const row of rows) {
    const key = `${row.userId} ${row.bookId}`;
    const format = row.status === "read" ? row.format : loggedFormat(row);
    const item = items.get(key) ?? {
      user: { id: row.userId, name: row.userName },
      book: listedBook(source, row),
      format,
      amount: 0,
    };
    if (item.format !== format) item.format = null;
    item.amount += amounts.get(row.readingId) ?? 0;
    items.set(key, item);
  }
  return [...items.values()].sort((a, b) => b.amount - a.amount);
}

/**
 * Reading statistics of one user, or of the whole household when `userId` is
 * missing (a book read by two people counts twice); null for an unknown user.
 * `today` is the client's, as `YYYY-MM-DD`: it decides how much of `year` has
 * passed.
 */
export function statistics(
  db: Database,
  source: StatisticsSource,
  userId: string | undefined,
  year: number,
  today: string,
) {
  if (userId && !isMember(db, source, userId)) return null;
  const { person, readingGoal } = source;
  const reads = finishedBooks(db, source, userId);
  const entries = progressEntries(db, source, userId);
  const goals = db
    .select({
      userId: readingGoal.userId,
      userName: person.name,
      year: readingGoal.year,
      books: readingGoal.books,
      pages: readingGoal.pages,
    })
    .from(readingGoal)
    .innerJoin(person, eq(person.id, readingGoal.userId))
    .where(userId ? eq(readingGoal.userId, userId) : undefined)
    .orderBy(asc(person.name), asc(person.id))
    .all();
  const reached = reachedByDate(entries, reads);
  const inUnit = (unit: Unit) =>
    reached
      .filter((day) => day.unit === unit)
      .map((day) => ({ date: day.date, n: day.n }));

  const finished = reads.filter((r) => r.endedOn && yearOf(r.endedOn) === year);
  const booksPerMonth = perMonth(
    finished.map((read) => ({ date: read.endedOn ?? "", n: 1 })),
    year,
  );
  const pagesPerMonth = perMonth(inUnit("pages"), year);
  const timePerMonth = perMonth(inUnit("time"), year);
  const pagesRead = pagesPerMonth.reduce((sum, n) => sum + n, 0);
  const timeListened = timePerMonth.reduce((sum, n) => sum + n, 0);
  const days = daysPassed(year, today);

  const perYear = new Map<number, number>();
  for (const read of reads) {
    if (!read.endedOn) continue;
    const y = yearOf(read.endedOn);
    perYear.set(y, (perYear.get(y) ?? 0) + 1);
  }
  const years = new Set([
    ...perYear.keys(),
    ...entries.map((entry) => yearOf(entry.date)),
    ...goals.map((g) => g.year),
  ]);

  const yearGoals = goals.filter((g) => g.year === year);
  const goal =
    userId && yearGoals[0]
      ? goalProgress(
          yearGoals[0],
          { books: finished.length, pages: pagesRead },
          year,
          today,
        )
      : null;
  const memberGoals = userId
    ? []
    : yearGoals.map((row) => {
        const memberReads = reads.filter((r) => r.userId === row.userId);
        const memberEntries = entries.filter((e) => e.userId === row.userId);
        const memberFinished = memberReads.filter(
          (r) => r.endedOn && yearOf(r.endedOn) === year,
        );
        const memberPages = reachedByDate(memberEntries, memberReads)
          .filter((day) => day.unit === "pages" && yearOf(day.date) === year)
          .reduce((sum, day) => sum + day.n, 0);
        return {
          user: { id: row.userId, name: row.userName },
          ...goalProgress(
            row,
            { books: memberFinished.length, pages: memberPages },
            year,
            today,
          ),
        };
      });

  return {
    year,
    booksFinished: finished.length,
    pagesRead,
    pagesPerDay: days ? Math.round(pagesRead / days) : 0,
    timeListened,
    timePerDay: days ? Math.round(timeListened / days) : 0,
    listened: listenedReads(
      db,
      source,
      amountPerRead(reached, "time", datePrefix(year)),
    ),
    notInLibrary: finished.filter((read) => !read.inLibrary).length,
    averageRating: averageRating(finished.map((read) => read.rating)),
    booksPerMonth,
    pagesPerMonth,
    timePerMonth,
    byGenre: perGenre(finished),
    byFormat: perFormat(finished),
    booksPerYear: [...perYear]
      .map(([y, books]) => ({ year: y, books }))
      .sort((a, b) => a.year - b.year),
    undated: reads.filter((read) => !read.endedOn).length,
    allTime: reads.length,
    years: [...years].sort((a, b) => a - b),
    goal,
    memberGoals,
  };
}
