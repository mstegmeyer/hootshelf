import { daysBetween, fromIsoDate, toIsoDate } from "./dates.ts";

/**
 * When a book is finished for somebody who goes on as fast as from its first
 * day to `today`, both counted. `reached` and `total` are pages or
 * milliseconds, and so is `perDay`. Null where that says nothing: without a
 * start day or a total, before the first page, at the end, and when it would
 * take more than a year. `perDay` is null where the pace rounds to no `unit`.
 */
export function finishEstimate({
  startedOn,
  today,
  reached,
  total,
  unit = 1,
}: {
  startedOn: string | null;
  today: string;
  reached: number;
  total: number | null;
  /** The smallest amount a pace is said in: a page, or a minute. */
  unit?: number;
}): { perDay: number | null; finishOn: string } | null {
  if (!startedOn || !total || reached <= 0 || reached >= total) return null;
  const days = daysBetween(startedOn, today) + 1;
  if (days < 1) return null;
  const left = Math.ceil(((total - reached) * days) / reached);
  if (left > 365) return null;
  const finish = fromIsoDate(today);
  finish.setDate(finish.getDate() + left);
  return {
    perDay: Math.round(reached / days / unit) * unit || null,
    finishOn: toIsoDate(finish),
  };
}
