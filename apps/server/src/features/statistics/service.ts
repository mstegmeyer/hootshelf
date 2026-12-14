import { averageRating, shareOf } from "@hootshelf/core";
import { and, asc, desc, eq, like } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import {
  book,
  genre,
  reading,
  readingProgress,
  user,
} from "../../db/schema.ts";
import { coverUrls } from "../books/covers.ts";
import type { GenreRef } from "../books/service.ts";
import { audiobookOnly, owned } from "../reading/service.ts";

/** Everyone in the household, for choosing whose statistics to show. */
export function listMembers(db: Db) {
  return db
    .select({ id: user.id, name: user.name })
    .from(user)
    .orderBy(asc(user.name), asc(user.id))
    .all();
}

type Unit = "pages" | "time";

/**
 * What was read or listened to per date. Each progress entry counts its
 * stretch in its own unit, from where the previous entry of the same
 * read-through left off (the first from the start); a dated finished read
 * without entries counts the whole book on the finish date, in pages when the
 * book has both totals, unless an audiobook is its only form. Entries without a share count nothing and are not the
 * previous entry.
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
    audiobookOnly: boolean;
  }[],
) {
  const reached: { date: string; unit: Unit; n: number }[] = [];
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
  let previous = { readingId: "", share: 0 };
  for (const { entry, share } of withShare) {
    const from = previous.readingId === entry.readingId ? previous.share : 0;
    const [unit, total, value] =
      entry.page !== null
        ? (["pages", entry.pageCount, entry.page] as const)
        : (["time", entry.duration, entry.time] as const);
    const done = Math.min(value ?? 0, total ?? 0);
    reached.push({
      date: entry.date,
      unit,
      n: Math.max(0, done - Math.round(from * (total ?? 0))),
    });
    previous = { readingId: entry.readingId, share };
  }
  const withEntries = new Set(withShare.map(({ entry }) => entry.readingId));
  for (const read of reads) {
    if (!read.endedOn || withEntries.has(read.id)) continue;
    if (read.pageCount && !(read.audiobookOnly && read.duration)) {
      reached.push({ date: read.endedOn, unit: "pages", n: read.pageCount });
    } else if (read.duration) {
      reached.push({ date: read.endedOn, unit: "time", n: read.duration });
    }
  }
  return reached;
}

const yearOf = (date: string) => Number(date.slice(0, 4));
const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;

function perMonth(values: { date: string; n: number }[], year: number) {
  const months = Array<number>(12).fill(0);
  for (const { date, n } of values) {
    if (yearOf(date) === year)
      months[monthOf(date)] = (months[monthOf(date)] ?? 0) + n;
  }
  return months;
}

/** Days of `year` that have passed by `now`, which is included. */
function daysPassed(year: number, now: string) {
  const days = (date: string) => {
    const d = new Date(0);
    d.setUTCFullYear(yearOf(date), monthOf(date), Number(date.slice(8, 10)));
    return d.getTime() / 86_400_000;
  };
  if (year > yearOf(now)) return 0;
  const padded = String(year).padStart(4, "0");
  const end = year < yearOf(now) ? `${padded}-12-31` : now;
  return days(end) - days(`${padded}-01-01`) + 1;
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

function checkUser(db: Db, userId: string | undefined) {
  if (userId && !db.select().from(user).where(eq(user.id, userId)).get()) {
    throw new ApiError(404, "not_found", "User not found");
  }
}

/**
 * The read-throughs behind one bar of `booksPerMonth`: finished, with `endedOn`
 * in `year` and `month` (1 to 12), of one user or of the whole household when
 * `userId` is missing (a book read by two people is there once per reader).
 * Newest `endedOn` first.
 */
export function finishedInMonth(
  db: Db,
  userId: string | undefined,
  year: number,
  month: number,
) {
  checkUser(db, userId);
  const prefix = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-`;
  return db
    .select({
      readingId: reading.id,
      userId: user.id,
      userName: user.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      endedOn: reading.endedOn,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .innerJoin(user, eq(user.id, reading.userId))
    .where(
      and(
        userId ? eq(reading.userId, userId) : undefined,
        eq(reading.status, "read"),
        like(reading.endedOn, `${prefix}%`),
      ),
    )
    .orderBy(desc(reading.endedOn), asc(book.title), asc(reading.id))
    .all()
    .map((row) => ({
      readingId: row.readingId,
      user: { id: row.userId, name: row.userName },
      book: {
        id: row.bookId,
        title: row.title,
        authors: row.authors,
        thumbnailUrl: coverUrls(row.bookId, row.coverPath).thumbnailUrl,
      },
      endedOn: row.endedOn ?? "",
    }));
}

/**
 * Reading statistics of one user, or of the whole household when `userId` is
 * missing (a book read by two people counts twice). `today` is the client's,
 * as `YYYY-MM-DD`: it decides how much of `year` has passed.
 */
export function statistics(
  db: Db,
  userId: string | undefined,
  year: number,
  today: string,
) {
  checkUser(db, userId);
  const who = userId ? eq(reading.userId, userId) : undefined;
  const reads = db
    .select({
      id: reading.id,
      endedOn: reading.endedOn,
      rating: reading.rating,
      pageCount: book.pageCount,
      duration: book.duration,
      audiobookOnly: audiobookOnly(book.id).mapWith(Boolean),
      inLibrary: owned.mapWith(Boolean),
      genre: { id: genre.id, key: genre.key, name: genre.name },
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .leftJoin(genre, eq(genre.id, book.genreId))
    .where(and(who, eq(reading.status, "read")))
    .all();
  const entries = db
    .select({
      readingId: readingProgress.readingId,
      date: readingProgress.date,
      page: readingProgress.page,
      time: readingProgress.time,
      pageCount: book.pageCount,
      duration: book.duration,
    })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(who)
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
  ]);

  return {
    year,
    booksFinished: finished.length,
    pagesRead,
    pagesPerDay: days ? Math.round(pagesRead / days) : 0,
    timeListened,
    timePerDay: days ? Math.round(timeListened / days) : 0,
    notInLibrary: finished.filter((read) => !read.inLibrary).length,
    averageRating: averageRating(finished.map((read) => read.rating)),
    booksPerMonth,
    pagesPerMonth,
    timePerMonth,
    byGenre: perGenre(finished),
    booksPerYear: [...perYear]
      .map(([y, books]) => ({ year: y, books }))
      .sort((a, b) => a.year - b.year),
    undated: reads.filter((read) => !read.endedOn).length,
    allTime: reads.length,
    years: [...years].sort((a, b) => a - b),
  };
}
