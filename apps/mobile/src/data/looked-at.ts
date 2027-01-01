// The books whose page was opened last, which only this phone knows.

import { eq } from "drizzle-orm";
import { type LibraryItem, listLibrary } from "./library.ts";
import { readOnce } from "./read-once.ts";
import { type LocalDb, setting } from "./schema.ts";

const key = "find.lookedAt";
const shown = 3;
// More than are shown, so that a deleted one leaves no gap.
const kept = 10;

const readLibrary = readOnce(listLibrary);

// Its own, and not `dataChanged`: opening a book's page would otherwise make
// every mounted screen read the copy again.
const listeners = new Set<() => void>();

/** Calls `listener` when a book is noted; returns the unsubscribe. */
export function subscribeLookedAt(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The noted ids as stored: a string, so that it can be a snapshot. */
export const lookedAtIds = (db: LocalDb): string =>
  db.select().from(setting).where(eq(setting.key, key)).get()?.value ?? "[]";

export function noteLookedAt(db: LocalDb, bookId: string) {
  const before: string[] = JSON.parse(lookedAtIds(db));
  if (before[0] === bookId) return;
  const value = JSON.stringify(
    [bookId, ...before.filter((id) => id !== bookId)].slice(0, kept),
  );
  db.insert(setting)
    .values({ key, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
  for (const listener of listeners) listener();
}

export function lookedAt(
  db: LocalDb,
  userId: string,
  noted = lookedAtIds(db),
): LibraryItem[] {
  const last: string[] = JSON.parse(noted);
  if (last.length === 0) return [];
  const books = new Map(
    readLibrary(db, userId).items.map((item) => [item.id, item]),
  );
  return last.flatMap((id) => books.get(id) ?? []).slice(0, shown);
}
