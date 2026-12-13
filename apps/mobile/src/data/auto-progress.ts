import { shareOf, type Totals } from "./share.ts";

/** A progress entry holds a page or a time, never both. */
export type LoggedEntry = {
  id: string;
  date: string;
  page: number | null;
  time: number | null;
};

/**
 * Whether an automatic entry may be written: it is further into the book than
 * every entry of its read-through, and none of them is dated after it.
 * Entries of its own unit compare by value, entries of the other by share.
 * Mirrors `addProgress` with `automatic` in
 * apps/server/src/features/reading/service.ts.
 */
export function raisesProgress(
  entries: readonly Omit<LoggedEntry, "id">[],
  entry: Omit<LoggedEntry, "id">,
  totals: Totals,
) {
  const ownShare = shareOf(entry, totals);
  const isPage = entry.page !== null;
  return !entries.some((logged) => {
    if (logged.date > entry.date) return true;
    if ((logged.page !== null) === isPage) {
      return (
        (logged.page ?? logged.time ?? 0) >= (entry.page ?? entry.time ?? 0)
      );
    }
    const share = shareOf(logged, totals);
    return share !== null && ownShare !== null && share >= ownShare;
  });
}

/** The entry a page reached on `date` raises: that day's page entry with the highest page (then the greatest id); null when the day has none. */
export function dayEntry(entries: readonly LoggedEntry[], date: string) {
  let found: (LoggedEntry & { page: number }) | null = null;
  for (const entry of entries) {
    if (entry.date !== date || entry.page === null) continue;
    if (
      !found ||
      entry.page > found.page ||
      (entry.page === found.page && entry.id > found.id)
    ) {
      found = { ...entry, page: entry.page };
    }
  }
  return found;
}
