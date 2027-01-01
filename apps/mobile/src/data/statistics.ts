// The Statistics screen's answers from the local copy, equal to what
// GET /statistics and the routes under it for lists and members answer for the
// same data. The queries are the server's own, from packages/queries; the
// parity tests in statistics.test.ts compare the answers.

import * as queries from "@hootshelf/queries";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { coverUrls } from "./library.ts";
import { audiobookOnly, owned } from "./reading.ts";
import {
  book,
  genre,
  type LocalDb,
  member,
  reading,
  readingGoal,
  readingProgress,
} from "./schema.ts";
import { latestEntry, latestIsAutomatic } from "./share.ts";

type StatisticsApi = ReturnType<typeof createApi>["statistics"];
export type Statistics = InferResponseType<StatisticsApi["$get"], 200>;
export type Finished = InferResponseType<
  StatisticsApi["finished"]["$get"],
  200
>;
export type FinishedUndated = InferResponseType<
  StatisticsApi["finished"]["undated"]["$get"],
  200
>;
export type ReadInMonth = InferResponseType<StatisticsApi["read"]["$get"], 200>;
export type Members = InferResponseType<StatisticsApi["members"]["$get"], 200>;

const source: queries.StatisticsSource = {
  person: member,
  book,
  genre,
  reading,
  readingProgress,
  readingGoal,
  owned,
  audiobookOnly,
  latestEntry: { ...latestEntry, automatic: latestIsAutomatic },
  thumbnailUrl: (bookId, coverPath, coverTone) =>
    coverUrls(bookId, coverPath, coverTone).thumbnailUrl,
};

/** Everyone in the household, for choosing whose statistics to show. */
export const listMembers = (db: LocalDb): Members => ({
  items: queries.listMembers(db, source),
});

/** The books finished in a year, or in its month or genre; null where the API answers 404. */
export function finishedIn(
  db: LocalDb,
  selection: Parameters<typeof queries.finishedIn>[2],
): Finished | null {
  const items = queries.finishedIn(db, source, selection);
  return items && { items };
}

/** The books finished without a date; null where the API answers 404. */
export function finishedUndated(
  db: LocalDb,
  userId: string | undefined,
): FinishedUndated | null {
  const items = queries.finishedUndated(db, source, userId);
  return items && { items };
}

/** The books read or listened to in a month; null where the API answers 404. */
export function readInMonth(
  db: LocalDb,
  selection: Parameters<typeof queries.readInMonth>[2],
): ReadInMonth | null {
  const items = queries.readInMonth(db, source, selection);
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
 * The years the Journal's menu offers, the latest first: this year, and every
 * year of data up to the next. Data dated later adds none, so a progress entry
 * logged ahead cannot reach it.
 */
export const statisticsYears = (
  thisYear: number,
  dataYears: readonly number[],
): number[] =>
  [
    ...new Set([thisYear, ...dataYears.filter((year) => year <= thisYear + 1)]),
  ].sort((a, b) => b - a);

/**
 * What is being listened to, the last begun first, then what came to an end,
 * the latest first, and last what has no date.
 */
export const latestListened = <
  T extends Pick<
    Statistics["listened"][number],
    "status" | "startedOn" | "endedOn"
  >,
>(
  listened: readonly T[],
): T[] => {
  const rank = (read: T) =>
    read.status === "reading" ? 0 : read.endedOn ? 1 : 2;
  const day = (read: T) =>
    (read.status === "reading" ? read.startedOn : read.endedOn) ?? "";
  return [...listened].sort(
    (a, b) => rank(a) - rank(b) || day(b).localeCompare(day(a)),
  );
};
