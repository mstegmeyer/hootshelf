// Lookups on the local copy shared by queue.ts (making a change) and apply.ts
// (applying it).

import { isFinalEntry, type Wanted } from "@hootshelf/core";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Seen } from "./queue-types.ts";
import { wantedAt } from "./reading.ts";
import {
  book,
  type LocalDb,
  loan,
  reading,
  readingProgress,
} from "./schema.ts";

/** The review columns of a read-through without a review. */
export const noReview = { rating: null, note: null };

export const findBook = (db: LocalDb, bookId: string) =>
  db
    .select({
      id: book.id,
      title: book.title,
      pageCount: book.pageCount,
      duration: book.duration,
    })
    .from(book)
    .where(eq(book.id, bookId))
    .get();

/** The user's newest read-through of a book: their current status. */
export const currentReading = (db: LocalDb, userId: string, bookId: string) =>
  db
    .select()
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .limit(1)
    .get();

export type Current = ReturnType<typeof currentReading>;

/** All the user wants to read, in reach or not, in their order. */
export const wantedBooks = (db: LocalDb, userId: string): Wanted[] =>
  db
    .select({ id: reading.id, bookId: reading.bookId, order: wantedAt })
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.status, "want")))
    .orderBy(desc(wantedAt), desc(reading.id))
    .all();

export const isSeen = (current: Current, seen: Seen) =>
  current?.id === seen?.id && current?.status === seen?.status;

export const readingOwner = (db: LocalDb, id: string) =>
  db
    .select({ userId: reading.userId, bookId: reading.bookId })
    .from(reading)
    .where(eq(reading.id, id))
    .get();

export const activeLoan = (db: LocalDb, copyId: string) =>
  db
    .select({ id: loan.id })
    .from(loan)
    .where(and(eq(loan.copyId, copyId), isNull(loan.endedOn)))
    .get();

export function completePageCount(
  db: LocalDb,
  found: { id: string; pageCount: number | null },
  pageCount: number | undefined,
) {
  if (found.pageCount !== null || !pageCount) return found.pageCount;
  db.update(book).set({ pageCount }).where(eq(book.id, found.id)).run();
  return pageCount;
}

export function completeDuration(
  db: LocalDb,
  found: { id: string; duration: number | null },
  duration: number | undefined,
) {
  if (found.duration !== null || !duration) return found.duration;
  db.update(book).set({ duration }).where(eq(book.id, found.id)).run();
  return duration;
}

/** The book's totals, filled from what the change sent where the book has none. */
export const totalsFor = (
  found: { pageCount: number | null; duration: number | null },
  input: { pageCount?: number; duration?: number },
) => ({
  pageCount: found.pageCount ?? input.pageCount ?? null,
  duration: found.duration ?? input.duration ?? null,
});

/** Whether the server would refuse the entry as beyond the end of the book. */
export const isBeyondEnd = (
  { page, time }: { page?: number; time?: number },
  totals: { pageCount: number | null; duration: number | null },
) =>
  (page !== undefined && !!totals.pageCount && page > totals.pageCount) ||
  (time !== undefined && !!totals.duration && time > totals.duration);

/** A loan of one of the household's copies of the books, or of `copyIds` among them, that is not returned. */
export const lentAmong = (db: LocalDb, bookIds: string[], copyIds?: string[]) =>
  db
    .select({ bookId: loan.bookId })
    .from(loan)
    .where(
      and(
        inArray(loan.bookId, bookIds),
        isNull(loan.endedOn),
        // A lent copy; a borrowed book has no copy of ours.
        isNotNull(loan.copyId),
        copyIds && inArray(loan.copyId, copyIds),
      ),
    )
    .get();

/** The highest page logged for the book, by anyone. */
export const highestPage = (db: LocalDb, bookId: string) =>
  db
    .select({ page: readingProgress.page })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .where(eq(reading.bookId, bookId))
    .orderBy(desc(readingProgress.page))
    .limit(1)
    .get()?.page ?? null;

export const progressOf = (db: LocalDb, readingId: string) =>
  db
    .select({
      id: readingProgress.id,
      date: readingProgress.date,
      page: readingProgress.page,
      time: readingProgress.time,
    })
    .from(readingProgress)
    .where(eq(readingProgress.readingId, readingId))
    .all();

/** One of the user's progress entries of the book, as it is in the copy. */
export function ownEntry(
  db: LocalDb,
  userId: string,
  bookId: string,
  progressId: string,
) {
  const entry = db
    .select()
    .from(readingProgress)
    .where(eq(readingProgress.id, progressId))
    .get();
  const owner = entry && readingOwner(db, entry.readingId);
  return owner?.userId === userId && owner.bookId === bookId
    ? entry
    : undefined;
}

/**
 * Whether deleting the entry reads the book again, as on the server's
 * `deleteProgress`: it is the final entry of the current read-through, which
 * is read.
 */
export function reopensWithout(
  db: LocalDb,
  userId: string,
  found: { id: string; pageCount: number | null; duration: number | null },
  entry: typeof readingProgress.$inferSelect,
) {
  const current = currentReading(db, userId, found.id);
  return (
    current?.id === entry.readingId &&
    current.status === "read" &&
    isFinalEntry(entry, current, found)
  );
}

/** Deletes an entry from the copy as the server's `deleteProgress` does. */
export function deleteEntry(
  db: LocalDb,
  userId: string,
  found: { id: string; pageCount: number | null; duration: number | null },
  entry: typeof readingProgress.$inferSelect,
) {
  const reopens = reopensWithout(db, userId, found, entry);
  db.delete(readingProgress).where(eq(readingProgress.id, entry.id)).run();
  if (reopens) {
    db.update(reading)
      .set({ status: "reading", endedOn: null })
      .where(eq(reading.id, entry.readingId))
      .run();
  }
}

/** Whether the read-through is finished or abandoned, so may have a review. */
export const isReviewable = (db: LocalDb, readingId: string) => {
  const status = db
    .select({ status: reading.status })
    .from(reading)
    .where(eq(reading.id, readingId))
    .get()?.status;
  return status === "read" || status === "abandoned";
};
