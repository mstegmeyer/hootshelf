import { and, desc, eq } from "drizzle-orm";
import { book, type LocalDb, reading, setting } from "./schema.ts";
import { dataChanged } from "./version.ts";

export type ReaderQuestion = "start" | "again" | "pickUp";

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

/** What the reader asks when it opens the book; null when it asks nothing. */
export function readerQuestion(
  db: LocalDb,
  userId: string,
  bookId: string,
): ReaderQuestion | null {
  const inCopy = db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!inCopy) return null;
  const { status, state } = readThroughState(db, userId, bookId);
  if (status === "reading") return null;
  const answer = db
    .select({ value: setting.value })
    .from(setting)
    .where(eq(setting.key, answerKey(bookId)))
    .get();
  if (answer?.value === state) return null;
  if (status === "read") return "again";
  if (status === "abandoned") return "pickUp";
  return "start";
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
