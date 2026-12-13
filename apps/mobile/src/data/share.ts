// Mirrors apps/server/src/features/reading/share.ts; the parity tests of the
// reading, library and statistics queries hold the two together.

import { sql } from "drizzle-orm";

/** The longest audiobook an entry can name: 1000 hours, in milliseconds. */
export const maxDuration = 3_600_000_000;

export type Reached = { page: number | null; time: number | null };
export type Totals = { pageCount: number | null; duration: number | null };

/**
 * How far into the book an entry is, from 0 to 1; null when the total of its
 * unit is missing, which makes it comparable with nothing.
 */
export function shareOf(entry: Reached, book: Totals): number | null {
  const [reached, total] =
    entry.page !== null
      ? [entry.page, book.pageCount]
      : [entry.time, book.duration];
  if (reached === null || !total) return null;
  return Math.min(1, reached / total);
}

/**
 * The entry that counts as the latest of a read-through: the last date, then
 * the one furthest into the book, with entries that have no share last, then
 * the higher page and the higher time.
 */
export function latestOf<T extends Reached & { date: string }>(
  entries: readonly T[],
  book: Totals,
): T | undefined {
  const share = (entry: T) => shareOf(entry, book) ?? -1;
  return entries.reduce<T | undefined>((latest, entry) => {
    if (!latest) return entry;
    const order =
      entry.date.localeCompare(latest.date) ||
      share(entry) - share(latest) ||
      (entry.page ?? -1) - (latest.page ?? -1) ||
      (entry.time ?? -1) - (latest.time ?? -1);
    return order > 0 ? entry : latest;
  }, undefined);
}

// Written out with table names, for a `reading_progress` row joined to its
// `book`: Drizzle leaves columns unqualified in single-table queries, which
// would bind them to a subquery's table.
export const entryShare = sql<
  number | null
>`(case when "reading_progress"."page" is not null then (case when "book"."page_count" > 0 then min(1.0, 1.0 * "reading_progress"."page" / "book"."page_count") end) else (case when "book"."duration" > 0 then min(1.0, 1.0 * "reading_progress"."time" / "book"."duration") end) end)`;

const latestFirst = sql`"reading_progress"."date" desc, ${entryShare} desc, "reading_progress"."page" desc, "reading_progress"."time" desc`;

const latestColumn = (column: "page" | "time") =>
  sql<
    number | null
  >`(select "reading_progress"."${sql.raw(column)}" from "reading_progress" join "book" on "book"."id" = "reading"."book_id" where "reading_progress"."reading_id" = "reading"."id" order by ${latestFirst} limit 1)`;

/**
 * The page and the time of a read-through's latest entry, for a query on
 * `reading`.
 */
export const latestEntry = {
  page: latestColumn("page"),
  time: latestColumn("time"),
};
