import { type Reached, shareOf, type Totals } from "./share.ts";

/** Whole percent of a total reached, stopping at 100. */
export const percent = (reached: number, total: number) =>
  Math.min(100, Math.round((reached / total) * 100));

/**
 * The share of the book reached, by page or by time, as a whole percent;
 * null without the total of the entry's unit. An entry with a page but no
 * page count in the book is measured by its time, when it has one.
 */
export function reachedPercent(
  reached: Reached,
  totals: Totals,
): number | null {
  const share =
    shareOf(reached, totals) ??
    (reached.page !== null
      ? shareOf({ page: null, time: reached.time }, totals)
      : null);
  return share === null ? null : Math.round(share * 100);
}
