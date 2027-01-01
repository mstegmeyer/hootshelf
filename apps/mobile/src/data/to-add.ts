// The "To add" list: books scanned while the server could not be reached,
// each with where it goes. Only this phone knows them; once the server
// answers, each is looked up and confirmed or discarded.

import { asc, eq } from "drizzle-orm";
import { lastingContact } from "./queue.ts";
import {
  bookIdentifier,
  type LocalDb,
  type ToAddDestination,
  toAdd,
} from "./schema.ts";
import { dataChanged } from "./version.ts";

export type ToAddEntry = typeof toAdd.$inferSelect;

/**
 * Puts a scanned book on the list; returns the entry's id. A person a queued
 * lend made up is kept by name, since their id on the phone does not outlive
 * the next pull.
 */
export function keepToAdd(
  db: LocalDb,
  entry: { isbn13: string; destination: ToAddDestination; scannedAt: number },
) {
  const { destination } = entry;
  const { seq } = db
    .insert(toAdd)
    .values({
      ...entry,
      destination:
        destination.kind === "borrowed"
          ? { ...destination, contact: lastingContact(db, destination.contact) }
          : destination,
    })
    .returning({ seq: toAdd.seq })
    .get();
  dataChanged();
  return seq;
}

/** The entries in the order they were scanned. */
export function listToAdd(db: LocalDb): ToAddEntry[] {
  return db.select().from(toAdd).orderBy(asc(toAdd.seq)).all();
}

export function getToAdd(db: LocalDb, seq: number): ToAddEntry | null {
  return db.select().from(toAdd).where(eq(toAdd.seq, seq)).get() ?? null;
}

/** The name a scan is held by while its removal can still be undone. */
export const scanKey = (seq: number) => `scan:${seq}` as const;

export type IsScanHeld = (key: ReturnType<typeof scanKey>) => boolean;

export function toAddCount(db: LocalDb, isHeld: IsScanHeld = () => false) {
  return listToAdd(db).filter(({ seq }) => !isHeld(scanKey(seq))).length;
}

/** Takes an entry off the list once it was added or discarded. */
export function removeToAdd(db: LocalDb, seq: number) {
  db.delete(toAdd).where(eq(toAdd.seq, seq)).run();
  dataChanged();
}

/**
 * The book of the phone's copy that has this ISBN-13, owned or not, as the
 * server's lookup names it in `bookId`; null when the copy has none.
 */
export function bookIdForIsbn(db: LocalDb, isbn13: string): string | null {
  return (
    db
      .select({ bookId: bookIdentifier.bookId })
      .from(bookIdentifier)
      .where(eq(bookIdentifier.isbn13, isbn13))
      .get()?.bookId ?? null
  );
}
