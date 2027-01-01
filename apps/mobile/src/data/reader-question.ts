import { and, desc, eq } from "drizzle-orm";
import { book, type LocalDb, reading, setting } from "./schema.ts";
import { dataChanged } from "./version.ts";

const answerKey = (bookId: string) => `justLooking:${bookId}`;

function readThroughState(db: LocalDb, userId: string, bookId: string) {
  const current = db
    .select({ id: reading.id, status: reading.status })
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .limit(1)
    .get();
  return {
    status: current?.status,
    state: current ? `${current.id}:${current.status}` : "none",
  };
}

/**
 * Whether the reader and the player offer "Start": the book has no
 * read-through yet and is not only looked at.
 */
export function offersToStart(
  db: LocalDb,
  userId: string,
  bookId: string,
): boolean {
  const inCopy = db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!inCopy) return false;
  const { status, state } = readThroughState(db, userId, bookId);
  if (status === "reading" || status === "read" || status === "abandoned") {
    return false;
  }
  const answer = db
    .select({ value: setting.value })
    .from(setting)
    .where(eq(setting.key, answerKey(bookId)))
    .get();
  return answer?.value !== state;
}

/** Remembers "Just looking" on this device for the book in its current read-through state. */
export function answerJustLooking(db: LocalDb, userId: string, bookId: string) {
  const value = readThroughState(db, userId, bookId).state;
  db.insert(setting)
    .values({ key: answerKey(bookId), value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
  dataChanged();
}

const lastPageKey = (bookId: string) => `lastPage:${bookId}`;

/**
 * Whether the reader offers to finish the book on reaching its last page: once
 * for each read-through, which this call uses up.
 */
export function seeLastPage(
  db: LocalDb,
  userId: string,
  bookId: string,
): boolean {
  const { status, state } = readThroughState(db, userId, bookId);
  if (status !== "reading") return false;
  const key = lastPageKey(bookId);
  const seen = db
    .select({ value: setting.value })
    .from(setting)
    .where(eq(setting.key, key))
    .get();
  if (seen?.value === state) return false;
  db.insert(setting)
    .values({ key, value: state })
    .onConflictDoUpdate({ target: setting.key, set: { value: state } })
    .run();
  return true;
}
