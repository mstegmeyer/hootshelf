// The books whose page was opened last, which only this phone knows.

import { eq } from "drizzle-orm";
import { type LibraryItem, listLibrary } from "./library.ts";
import { readOnce } from "./read-once.ts";
import { type LocalDb, setting } from "./schema.ts";
import { dataChanged } from "./version.ts";

const key = "find.lookedAt";
const shown = 3;
// More than are shown, so that a deleted one leaves no gap.
const kept = 10;

const readLibrary = readOnce(listLibrary);

function ids(db: LocalDb): string[] {
  const row = db.select().from(setting).where(eq(setting.key, key)).get();
  return row ? JSON.parse(row.value) : [];
}

export function noteLookedAt(db: LocalDb, bookId: string) {
  const before = ids(db);
  if (before[0] === bookId) return;
  const value = JSON.stringify(
    [bookId, ...before.filter((id) => id !== bookId)].slice(0, kept),
  );
  db.insert(setting)
    .values({ key, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
  dataChanged();
}

export function lookedAt(db: LocalDb, userId: string): LibraryItem[] {
  const last = ids(db);
  if (last.length === 0) return [];
  const books = new Map(
    readLibrary(db, userId).items.map((item) => [item.id, item]),
  );
  return last.flatMap((id) => books.get(id) ?? []).slice(0, shown);
}
