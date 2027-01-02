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

/**
 * The entry a page (or, with `unit` "time", a time) reached on `date` raises:
 * that day's entry of the unit with the highest value (then the greatest id);
 * null when the day has none.
 */
export function dayEntry(
  entries: readonly LoggedEntry[],
  date: string,
  unit: "page" | "time" = "page",
) {
  let found: { entry: LoggedEntry; value: number } | null = null;
  for (const entry of entries) {
    const value = entry[unit];
    if (entry.date !== date || value === null) continue;
    if (
      !found ||
      value > found.value ||
      (value === found.value && entry.id > found.entry.id)
    ) {
      found = { entry, value };
    }
  }
  return found?.entry ?? null;
}

/** Loading a track again may shift a player's place by a moment. */
const sameMs = 1000;

/**
 * Whether the time `reached` goes back along with a player that is moved from
 * `from` to `to`. Not when it is further on than the player was: then the
 * person only listens to an earlier passage again.
 */
export const goesBackWithPlayer = (reached: number, from: number, to: number) =>
  to < reached && from + sameMs >= reached;
