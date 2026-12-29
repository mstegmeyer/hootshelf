import { finishesBook, isFinalEntry, raisesProgress } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { reading, readingProgress } from "../../db/schema.ts";
import { findBook } from "../books/find.ts";
import {
  assertDateOrder,
  assertNotInFuture,
  belongsTo,
  completeDuration,
  completePageCount,
  formatOnFinish,
  isReplay,
  noReview,
  owner,
  readingChanged,
  readThroughOwner,
  readThroughs,
  type Totals,
  type Tx,
} from "./status.ts";

const progressOwner = (db: Db | Tx, id: string) =>
  db
    .select(owner)
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .where(eq(readingProgress.id, id))
    .get();

type Reach = {
  page?: number;
  time?: number;
  pageCount?: number;
  duration?: number;
};

/** The book's totals, filled from what the request sent where the book has none. */
const totalsFor = (
  found: Totals,
  input: { pageCount?: number; duration?: number },
): Totals => ({
  pageCount: found.pageCount ?? input.pageCount ?? null,
  duration: found.duration ?? input.duration ?? null,
});

/** Refuses an entry beyond the end of the book, or a time on a book with no length. */
function assertWithinBook({ page, time }: Reach, totals: Totals) {
  if (time !== undefined) {
    if (!totals.duration) {
      throw new ApiError(400, "no_duration", "The book has no length");
    }
    if (time > totals.duration) {
      throw new ApiError(400, "beyond_end", "The book is shorter");
    }
  }
  if (page !== undefined && totals.pageCount && page > totals.pageCount) {
    throw new ApiError(400, "beyond_last_page", "The book has fewer pages");
  }
}

export function addProgress(
  db: Db,
  clock: Clock,
  userId: string,
  bookId: string,
  input: {
    date: string;
    page?: number;
    time?: number;
    pageCount?: number;
    duration?: number;
    id?: string;
    readingId?: string;
    automatic?: boolean;
  },
) {
  assertNotInFuture(clock, input.date);
  db.transaction((tx) => {
    const found = findBook(tx, bookId);
    if (input.automatic) {
      raiseAutomaticProgress(db, tx, userId, bookId, found, input);
      return;
    }
    if (input.id && isReplay(progressOwner(tx, input.id), userId, bookId)) {
      return;
    }
    const [current] = readThroughs(tx, userId, bookId);
    let readingId = input.readingId;
    if (readingId) {
      // A late entry still belongs to its read-through when that was finished
      // or abandoned in the meantime.
      if (!belongsTo(readThroughOwner(tx, readingId), userId, bookId)) {
        throw readingChanged();
      }
    } else {
      if (current?.status !== "reading") {
        throw new ApiError(409, "not_reading", "You are not reading this book");
      }
      readingId = current.id;
    }
    const totals = totalsFor(found, input);
    assertWithinBook(input, totals);
    // The last page finishes the book as `finish` does, with this entry as
    // its final one, which undoing the finish deletes.
    const finishes =
      current?.id === readingId &&
      current.status === "reading" &&
      finishesBook(input.page, totals.pageCount);
    if (finishes) assertDateOrder(current?.startedOn ?? null, input.date);
    completePageCount(db, found, input.pageCount);
    completeDuration(db, found, input.duration);
    tx.insert(readingProgress)
      .values({
        id: input.id,
        readingId,
        date: input.date,
        page: input.page,
        time: input.time,
      })
      .run();
    if (finishes) {
      // The entry just typed is the latest, and a page typed by hand.
      const format =
        current.format ??
        formatOnFinish(tx, bookId, {
          page: input.page ?? null,
          time: null,
          automatic: false,
        });
      tx.update(reading)
        .set({ status: "read", endedOn: input.date, format })
        .where(eq(reading.id, readingId))
        .run();
    }
  });
}

/**
 * The day's entry the app logs while reading: raises the entry `id` names, or
 * adds it. Changes nothing unless it is further into the book than every entry
 * of the read-through and none of them is dated after its date. Entries of
 * the same unit compare by value, entries of the other unit by share.
 */
function raiseAutomaticProgress(
  db: Db,
  tx: Tx,
  userId: string,
  bookId: string,
  found: { id: string; pageCount: number | null; duration: number | null },
  input: {
    date: string;
    page?: number;
    time?: number;
    pageCount?: number;
    duration?: number;
    id?: string;
    readingId?: string;
  },
) {
  const existing = input.id
    ? tx
        .select({
          readingId: readingProgress.readingId,
          date: readingProgress.date,
          page: readingProgress.page,
        })
        .from(readingProgress)
        .where(eq(readingProgress.id, input.id))
        .get()
    : undefined;
  let readingId = existing?.readingId ?? input.readingId;
  if (existing) {
    isReplay(progressOwner(tx, input.id ?? ""), userId, bookId);
  } else if (readingId) {
    if (!belongsTo(readThroughOwner(tx, readingId), userId, bookId)) {
      throw readingChanged();
    }
  } else {
    const [current] = readThroughs(tx, userId, bookId);
    if (current?.status !== "reading") {
      throw new ApiError(409, "not_reading", "You are not reading this book");
    }
    readingId = current.id;
  }
  if (!readingId) return;
  const totals = totalsFor(found, input);
  assertWithinBook(input, totals);
  const isPage = input.page !== undefined;
  if (existing && (existing.page !== null) !== isPage) return;
  const date = existing?.date ?? input.date;
  const own = { page: input.page ?? null, time: input.time ?? null };
  const entries = tx
    .select({
      date: readingProgress.date,
      page: readingProgress.page,
      time: readingProgress.time,
    })
    .from(readingProgress)
    .where(eq(readingProgress.readingId, readingId))
    .all();
  if (!raisesProgress(entries, { date, ...own }, totals)) return;
  completePageCount(db, found, input.pageCount);
  completeDuration(db, found, input.duration);
  if (existing && input.id) {
    tx.update(readingProgress)
      .set({ ...own, automatic: true })
      .where(eq(readingProgress.id, input.id))
      .run();
  } else {
    tx.insert(readingProgress)
      .values({ id: input.id, readingId, date, ...own, automatic: true })
      .run();
  }
}

/**
 * Deletes one of the user's progress entries of the book. The read-through's
 * page and time follow the entries left; when the entry was the final one of
 * the current read-through, which marked it as read, it is being read again
 * and loses its end and its review. An entry that is not one of the user's
 * for this book, or no longer exists, is 404.
 */
export function deleteProgress(
  db: Db,
  userId: string,
  bookId: string,
  progressId: string,
) {
  db.transaction((tx) => {
    const found = findBook(tx, bookId);
    if (!belongsTo(progressOwner(tx, progressId), userId, bookId)) {
      throw new ApiError(404, "not_found", "No such progress entry");
    }
    const entry = tx
      .select()
      .from(readingProgress)
      .where(eq(readingProgress.id, progressId))
      .get();
    if (!entry) return;
    tx.delete(readingProgress).where(eq(readingProgress.id, progressId)).run();
    const [current] = readThroughs(tx, userId, bookId);
    if (
      current?.id === entry.readingId &&
      current.status === "read" &&
      isFinalEntry(entry, current, found)
    ) {
      tx.update(reading)
        .set({ status: "reading", endedOn: null, ...noReview })
        .where(eq(reading.id, current.id))
        .run();
    }
  });
}
