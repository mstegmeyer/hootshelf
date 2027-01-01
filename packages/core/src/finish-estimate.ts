import { daysBetween, fromIsoDate, toIsoDate } from "./dates.ts";

/**
 * When a book is finished for somebody who goes on as fast as from its first
 * day to `today`, both counted. `reached` and `total` are pages or
 * milliseconds, and so is `perDay`. Null where that says nothing: without a
 * start day or a total, before the first page, at the end, and when it would
 * take more than a year.
 */
export function finishEstimate({
  startedOn,
  today,
  reached,
  total,
}: {
  startedOn: string | null;
  today: string;
  reached: number;
  total: number | null;
}): { perDay: number; finishOn: string } | null {
  if (!startedOn || !total || reached <= 0 || reached >= total) return null;
  const days = daysBetween(startedOn, today) + 1;
  if (days < 1) return null;
  const left = Math.ceil(((total - reached) * days) / reached);
  if (left > 365) return null;
  const finish = fromIsoDate(today);
  finish.setDate(finish.getDate() + left);
  return {
    perDay: Math.max(1, Math.round(reached / days)),
    finishOn: toIsoDate(finish),
  };
}
