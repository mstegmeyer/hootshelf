export type LoggedPage = { id: string; date: string; page: number };

/**
 * Whether an automatic entry dated `date` may show `page`: above every page
 * logged for its read-through, and no entry of it dated later. Mirrors
 * `addProgress` with `automatic` in apps/server/src/features/reading/service.ts.
 */
export function raisesProgress(
  entries: readonly LoggedPage[],
  date: string,
  page: number,
) {
  return entries.every((entry) => entry.page < page && entry.date <= date);
}

/** The entry a page reached on `date` raises: that day's entry with the highest page (then the greatest id); null when the day has none. */
export function dayEntry(entries: readonly LoggedPage[], date: string) {
  let found: LoggedPage | null = null;
  for (const entry of entries) {
    if (entry.date !== date) continue;
    if (
      !found ||
      entry.page > found.page ||
      (entry.page === found.page && entry.id > found.id)
    ) {
      found = entry;
    }
  }
  return found;
}
