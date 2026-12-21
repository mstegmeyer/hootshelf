// The Statistics screen's answers from the local copy, equal to what
// GET /statistics, /statistics/finished and /statistics/members answer for the
// same data. The rules mirror apps/server/src/features/statistics/service.ts;
// the parity tests in statistics.test.ts compare the two.

import {
  averageRating,
  daysPassed,
  goalProgress,
  shareOf,
} from "@hootshelf/core";
import { and, asc, desc, eq, like } from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { coverUrls } from "./library.ts";
import { owned } from "./reading.ts";
import {
  book,
  genre,
  type LocalDb,
  member,
  reading,
  readingGoal,
  readingProgress,
} from "./schema.ts";

type StatisticsApi = ReturnType<typeof createApi>["statistics"];
export type Statistics = InferResponseType<StatisticsApi["$get"], 200>;
export type FinishedInMonth = InferResponseType<
  StatisticsApi["finished"]["$get"],
  200
>;
export type Members = InferResponseType<StatisticsApi["members"]["$get"], 200>;
type GenreRef = Statistics["byGenre"][number]["genre"];

/** Everyone in the household, for choosing whose statistics to show. */
export function listMembers(db: LocalDb): Members {
  const items = db
    .select({ id: member.id, name: member.name })
    .from(member)
    .orderBy(asc(member.name), asc(member.id))
    .all();
  return { items };
}

type Unit = "pages" | "time";

/**
 * What was read or listened to per date. Each progress entry counts its
 * stretch in its own unit, from where the previous entry of the same
 * read-through left off (the first from the start); a dated finished read
 * without entries counts the whole book on the finish date, in pages when the
 * book has both totals. Entries without a share count nothing and are not the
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
    if (read.pageCount) {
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

/** Books per genre, most first, equal counts by genre id; books without a genre last. */
function perGenre(reads: { genre: GenreRef }[]) {
  const counts = new Map<string | null, { genre: GenreRef; books: number }>();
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

/**
 * The read-throughs behind one bar of `booksPerMonth`: finished, with `endedOn`
 * in `year` and `month` (1 to 12), of one user or of the whole household when
 * `userId` is missing (a book read by two people is there once per reader);
 * null where the API answers 404. Newest `endedOn` first.
 */
export function finishedInMonth(
  db: LocalDb,
  { userId, year, month }: { userId?: string; year: number; month: number },
): FinishedInMonth | null {
  if (
    userId &&
    !db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.id, userId))
      .get()
  ) {
    return null;
  }
  const prefix = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-`;
  const items = db
    .select({
      readingId: reading.id,
      userId: member.id,
      userName: member.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      endedOn: reading.endedOn,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .innerJoin(member, eq(member.id, reading.userId))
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
  return { items };
}

/**
 * The years the Statistics year stepper offers, sorted and without repeats:
 * this year and next, and every earlier year of data. Data dated after next
 * year adds no step, so a progress entry logged ahead cannot reach it.
 */
export function statisticsYears(
  thisYear: number,
  dataYears: readonly number[],
): number[] {
  const nextYear = thisYear + 1;
  const years = new Set([
    thisYear,
    nextYear,
    ...dataYears.filter((year) => year <= nextYear),
  ]);
  return [...years].sort((a, b) => a - b);
}

/**
 * Reading statistics of one user, or of the whole household when `userId` is
 * missing (a book read by two people counts twice); null where the API
 * answers 404. `today` is the phone's, as `YYYY-MM-DD`, as `GET /statistics`
 * takes it.
 */
export function statistics(
  db: LocalDb,
  userId: string | undefined,
  year: number,
  today: string,
): Statistics | null {
  if (
    userId &&
    !db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.id, userId))
      .get()
  ) {
    return null;
  }
  const who = userId ? eq(reading.userId, userId) : undefined;
  const reads = db
    .select({
      id: reading.id,
      userId: reading.userId,
      endedOn: reading.endedOn,
      rating: reading.rating,
      pageCount: book.pageCount,
      duration: book.duration,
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
    .where(who)
    .all();
  const goals = db
    .select({
      userId: readingGoal.userId,
      userName: member.name,
      year: readingGoal.year,
      books: readingGoal.books,
      pages: readingGoal.pages,
    })
    .from(readingGoal)
    .innerJoin(member, eq(member.id, readingGoal.userId))
    .where(userId ? eq(readingGoal.userId, userId) : undefined)
    .orderBy(asc(member.name), asc(member.id))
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
    goal,
    memberGoals,
  };
}
