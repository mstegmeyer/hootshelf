// The Statistics screen's answers from the local copy, equal to what
// GET /statistics, /statistics/finished and /statistics/members answer for the
// same data. The queries are the server's own, from packages/queries; the
// parity tests in statistics.test.ts compare the answers.

import * as queries from "@hootshelf/queries";
import { sql } from "drizzle-orm";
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

const source: queries.StatisticsSource = {
  person: member,
  book,
  genre,
  reading,
  readingProgress,
  readingGoal,
  owned,
  // Unlike the server, the phone counts a finished audiobook that has no
  // progress entries in pages as soon as its book has a page count.
  audiobookOnly: sql`0`,
  thumbnailUrl: (bookId, coverPath) =>
    coverUrls(bookId, coverPath).thumbnailUrl,
};

/** Everyone in the household, for choosing whose statistics to show. */
export const listMembers = (db: LocalDb): Members => ({
  items: queries.listMembers(db, source),
});

/** The books finished in a month; null where the API answers 404. */
export function finishedInMonth(
  db: LocalDb,
  { userId, year, month }: { userId?: string; year: number; month: number },
): FinishedInMonth | null {
  const items = queries.finishedInMonth(db, source, userId, year, month);
  return items && { items };
}

/** The statistics of a member or the household; null where the API answers 404. */
export const statistics = (
  db: LocalDb,
  userId: string | undefined,
  year: number,
  today: string,
): Statistics | null => queries.statistics(db, source, userId, year, today);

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
