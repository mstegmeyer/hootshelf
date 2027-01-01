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

/**
 * The entry that stays the latest when `entry` is logged next to `entries`:
 * one on a later day, or further into the book on the same day. Undefined
 * when the new entry becomes the latest or equals the one that is.
 */
export function outrankedBy<T extends Reached & { date: string }>(
  entries: readonly T[],
  entry: Reached & { date: string },
  book: Totals,
): T | undefined {
  const latest = latestOf<Reached & { date: string }>(
    [...entries, entry],
    book,
  );
  if (latest === entry) return undefined;
  const found = latest as T;
  const same =
    found.date === entry.date &&
    found.page === entry.page &&
    found.time === entry.time;
  return same ? undefined : found;
}

/**
 * The entries whose place one logged by hand takes: those of its day that are
 * further into the book, and would stay the latest. What is set last counts.
 */
export function replacedBy<T extends Reached & { date: string }>(
  entries: readonly T[],
  entry: Reached & { date: string },
  book: Totals,
): T[] {
  return entries.filter(
    (logged) =>
      logged.date === entry.date &&
      outrankedBy([logged], entry, book) !== undefined,
  );
}
