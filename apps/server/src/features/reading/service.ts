import {
  finishesBook,
  isFinalEntry,
  latestDay,
  raisesProgress,
  startsNewReadThrough,
} from "@hootshelf/core";
import {
  and,
  asc,
  type Column,
  count,
  desc,
  eq,
  gte,
  isNull,
  like,
  lt,
  ne,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { book, reading, readingProgress, user } from "../../db/schema.ts";
import { coverUrls, deleteCoverFiles } from "../books/covers.ts";
import { findBook } from "../books/find.ts";
import {
  deleteUnreferencedBook,
  isOwned,
  updateBook,
} from "../books/service.ts";
import { addedDay } from "./added-day.ts";
import { latestEntry, latestFirst } from "./share.ts";

/** The statuses a user picks directly; "read" is set by finishing. */
export type ActiveStatus = "want" | "reading" | "abandoned";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** A review belongs to a finished or abandoned read-through only. */
const noReview = { rating: null, note: null };

const readingChanged = () =>
  new ApiError(409, "reading_changed", "The reading changed in the meantime");

/**
 * The current read-through a client saw when the user made a change, null for
 * none. A change queued on a phone can arrive after the reading changed
 * elsewhere.
 */
type SeenReading = {
  id: string;
  status: (typeof reading.$inferSelect)["status"];
} | null;

/** Lets a client send a queued change again without applying it twice. */
type Replay = { id?: string; ifCurrent?: SeenReading };

type Owner = { userId: string; bookId: string };

/** The user's read-throughs of a book, newest (the current status) first. */
function readThroughs(db: Db | Tx, userId: string, bookId: string) {
  return db
    .select()
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all();
}

const owner = { userId: reading.userId, bookId: reading.bookId };

const readThroughOwner = (db: Db | Tx, id: string) =>
  db.select(owner).from(reading).where(eq(reading.id, id)).get();

const progressOwner = (db: Db | Tx, id: string) =>
  db
    .select(owner)
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .where(eq(readingProgress.id, id))
    .get();

const belongsTo = (found: Owner | undefined, userId: string, bookId: string) =>
  found?.userId === userId && found.bookId === bookId;

/**
 * Whether the row with a client-made id already exists for this user and
 * book, which makes the request that creates it a replay. The id on anyone
 * else's row is a conflict.
 */
function isReplay(found: Owner | undefined, userId: string, bookId: string) {
  if (!found) return false;
  if (!belongsTo(found, userId, bookId)) {
    throw new ApiError(409, "id_taken", "The id is already taken");
  }
  return true;
}

/** Refuses a change the client made while another read-through was current. */
function assertSeen(
  current: { id: string; status: string } | undefined,
  seen: SeenReading | undefined,
) {
  if (seen === undefined) return;
  if (current?.id !== seen?.id || current?.status !== seen?.status) {
    throw readingChanged();
  }
}

/** Whether the household owns the read book as a copy or an e-book file. */
export const owned = isOwned(sql.raw('"reading"."book_id"'));
/** Whether a book's only form is an audiobook: no copy, no EPUB, no PDF. */
export const audiobookOnly = (bookId: SQL | string | Column) =>
  sql`(exists (select 1 from "book_file" where "book_file"."book_id" = ${bookId} and "book_file"."format" = 'audio') and not exists (select 1 from "copy" where "copy"."book_id" = ${bookId}) and not exists (select 1 from "book_file" where "book_file"."book_id" = ${bookId} and "book_file"."format" <> 'audio'))`;
const borrowed = sql`exists (select 1 from "loan" where "loan"."book_id" = "reading"."book_id" and "loan"."direction" = 'borrowed' and "loan"."ended_on" is null)`;
const borrowedFrom = sql<
  string | null
>`(select "contact"."name" from "loan" join "contact" on "contact"."id" = "loan"."contact_id" where "loan"."book_id" = "reading"."book_id" and "loan"."direction" = 'borrowed' and "loan"."ended_on" is null order by "loan"."started_on" desc, "loan"."id" limit 1)`;
/** The read book's audiobook file, if it has one (at most one per book). */
const audiobookFileId = sql<
  string | null
>`(select "book_file"."id" from "book_file" where "book_file"."book_id" = "reading"."book_id" and "book_file"."format" = 'audio')`;
/** The read book's readable (non-protected) EPUB file, if it has one (at most one per book). */
const epubFileId = sql<
  string | null
>`(select "book_file"."id" from "book_file" where "book_file"."book_id" = "reading"."book_id" and "book_file"."format" = 'epub' and "book_file"."is_protected" = 0)`;

/** A read-through's progress entries, latest first. */
function entriesOf(db: Db | Tx, readingId: string) {
  return db
    .select({
      id: readingProgress.id,
      date: readingProgress.date,
      page: readingProgress.page,
      time: readingProgress.time,
    })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(eq(readingProgress.readingId, readingId))
    .orderBy(latestFirst, desc(readingProgress.id))
    .all();
}

/** The signed-in user's reading of a book with their earlier read-throughs. */
export function getMyReading(db: Db, userId: string, bookId: string) {
  findBook(db, bookId);
  const [current, ...earlier] = readThroughs(db, userId, bookId);
  const latest = current
    ? db
        .select(latestEntry)
        .from(reading)
        .where(eq(reading.id, current.id))
        .get()
    : undefined;
  const onWishlist =
    current?.status === "want" &&
    db
      .select({ id: reading.id })
      .from(reading)
      .where(and(eq(reading.id, current.id), not(or(owned, borrowed) as SQL)))
      .get() !== undefined;
  return {
    current: current
      ? {
          id: current.id,
          status: current.status,
          startedOn: current.startedOn,
          endedOn: current.endedOn,
          rating: current.rating,
          note: current.note,
          createdAt: current.createdAt,
          page: latest?.page ?? null,
          time: latest?.time ?? null,
          entries: entriesOf(db, current.id),
        }
      : null,
    earlier: earlier.map((r) => ({
      id: r.id,
      status: r.status,
      startedOn: r.startedOn,
      endedOn: r.endedOn,
      rating: r.rating,
      note: r.note,
    })),
    onWishlist,
  };
}

/** A new row must sort after the current one even within the same millisecond. */
const nextCreatedAt = (clock: Clock, current?: { createdAt: number }) =>
  Math.max(clock.now(), (current?.createdAt ?? 0) + 1);

function assertDateOrder(startedOn: string | null, endedOn: string | null) {
  if (startedOn !== null && endedOn !== null && endedOn < startedOn) {
    throw new ApiError(
      400,
      "ends_before_start",
      "A reading cannot end before it starts",
    );
  }
}

/**
 * Days come from the client's calendar, so the server cannot know today; it
 * refuses what no time zone has reached yet (UTC+14 is the furthest ahead).
 */
function assertNotInFuture(clock: Clock, date: string | null) {
  if (date !== null && date > latestDay(clock.now())) {
    throw new ApiError(400, "day_in_future", "A day cannot be in the future");
  }
}

/**
 * `date` is the day of the change in the reader's calendar, which starting to
 * read and abandoning record; `want` records none.
 */
export function setStatus(
  db: Db,
  clock: Clock,
  userId: string,
  bookId: string,
  status: ActiveStatus,
  date: string | null,
  { id, ifCurrent }: Replay = {},
) {
  if (status !== "want") assertNotInFuture(clock, date);
  db.transaction((tx) => {
    findBook(tx, bookId);
    if (id && isReplay(readThroughOwner(tx, id), userId, bookId)) return;
    const [current] = readThroughs(tx, userId, bookId);
    // Already applied: the client sent the same change again.
    if (
      ifCurrent &&
      current?.id === ifCurrent.id &&
      current.status === status
    ) {
      return;
    }
    assertSeen(current, ifCurrent);
    if (startsNewReadThrough(current, status)) {
      if (current?.status === "read" && status === "abandoned") {
        throw new ApiError(
          409,
          "already_finished",
          "A finished book cannot be abandoned",
        );
      }
      tx.insert(reading)
        .values({
          id,
          userId,
          bookId,
          status,
          startedOn: status === "reading" ? date : null,
          endedOn: status === "abandoned" ? date : null,
          createdAt: nextCreatedAt(clock, current),
          updatedAt: clock.now(),
        })
        .run();
    } else if (current && current.status !== status) {
      const startedOn =
        status === "reading" ? (current.startedOn ?? date) : current.startedOn;
      const endedOn = status === "abandoned" ? date : null;
      assertDateOrder(startedOn, endedOn);
      tx.update(reading)
        .set({
          status,
          startedOn,
          endedOn,
          ...(status === "abandoned" ? {} : noReview),
        })
        .where(eq(reading.id, current.id))
        .run();
    }
  });
}

/** Changes the start date of the current read-through; null forgets it. */
export function setStartDate(
  db: Db,
  clock: Clock,
  userId: string,
  bookId: string,
  date: string | null,
) {
  assertNotInFuture(clock, date);
  findBook(db, bookId);
  const [current] = readThroughs(db, userId, bookId);
  if (!current) throw new ApiError(404, "not_found", "No reading status");
  assertDateOrder(date, current.endedOn);
  db.update(reading)
    .set({ startedOn: date })
    .where(eq(reading.id, current.id))
    .run();
}

/** Saves the total page count on a book that has none yet. */
function completePageCount(
  db: Db,
  found: { id: string; pageCount: number | null },
  pageCount: number | undefined,
) {
  if (found.pageCount !== null || !pageCount) return found.pageCount;
  updateBook(db, found.id, { pageCount });
  return pageCount;
}

/** Saves the audiobook's length on a book that has none yet. */
function completeDuration(
  db: Db,
  found: { id: string; duration: number | null },
  duration: number | undefined,
) {
  if (found.duration !== null || !duration) return found.duration;
  updateBook(db, found.id, { duration });
  return duration;
}

type Reach = {
  page?: number;
  time?: number;
  pageCount?: number;
  duration?: number;
};
type Totals = { pageCount: number | null; duration: number | null };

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

/**
 * Deletes the entry finishing added to a read-through: dated its finish date,
 * at or beyond the last page or the end of the audio. Earlier entries stay.
 */
function deleteFinalEntry(
  tx: Tx,
  readThrough: { id: string; endedOn: string | null },
  { pageCount, duration }: Totals,
) {
  if (!readThrough.endedOn || !(pageCount || duration)) return;
  tx.delete(readingProgress)
    .where(
      and(
        eq(readingProgress.readingId, readThrough.id),
        eq(readingProgress.date, readThrough.endedOn),
        or(
          pageCount ? gte(readingProgress.page, pageCount) : undefined,
          duration ? gte(readingProgress.time, duration) : undefined,
        ),
      ),
    )
    .run();
}

/**
 * Marks the book as read on `date` (null: the user does not remember). On a
 * book already read this changes the finish date. With a date and a known
 * total the read-through ends with a progress entry at the end of the book, in
 * the unit of its latest entry. `pageCount` and `duration` are saved on a book
 * that has none yet.
 */
export function finish(
  db: Db,
  clock: Clock,
  userId: string,
  bookId: string,
  input: {
    date: string | null;
    pageCount?: number;
    duration?: number;
  } & Replay,
) {
  assertNotInFuture(clock, input.date);
  db.transaction((tx) => {
    const found = findBook(tx, bookId);
    if (input.id && isReplay(readThroughOwner(tx, input.id), userId, bookId)) {
      return;
    }
    const [current] = readThroughs(tx, userId, bookId);
    const seen = input.ifCurrent;
    // Already applied: the client sent the same change again.
    if (
      seen &&
      current?.id === seen.id &&
      current.status === "read" &&
      current.endedOn === input.date
    ) {
      return;
    }
    assertSeen(current, seen);
    if (current) assertDateOrder(current.startedOn, input.date);
    const pageCount = completePageCount(db, found, input.pageCount);
    const duration = completeDuration(db, found, input.duration);
    let id: string;
    if (!current) {
      id = tx
        .insert(reading)
        .values({
          id: input.id,
          userId,
          bookId,
          status: "read",
          endedOn: input.date,
          createdAt: clock.now(),
          updatedAt: clock.now(),
        })
        .returning({ id: reading.id })
        .get().id;
    } else {
      id = current.id;
      // The final entry follows the finish date when that changes.
      if (current.status === "read") {
        deleteFinalEntry(tx, current, { pageCount, duration });
      }
      tx.update(reading)
        .set({ status: "read", endedOn: input.date })
        .where(eq(reading.id, id))
        .run();
    }
    if (!input.date) return;
    const latest = tx
      .select(latestEntry)
      .from(reading)
      .where(eq(reading.id, id))
      .get();
    const listenedOnly = tx
      .select({ only: audiobookOnly(bookId).mapWith(Boolean) })
      .from(book)
      .where(eq(book.id, bookId))
      .get()?.only;
    const unit =
      latest?.time != null ||
      (latest?.page == null && (!pageCount || listenedOnly))
        ? "time"
        : "page";
    const total = unit === "time" ? duration : pageCount;
    if (!total) return;
    const reached = unit === "time" ? latest?.time : latest?.page;
    if (reached == null || reached < total) {
      tx.insert(readingProgress)
        .values({ readingId: id, date: input.date, [unit]: total })
        .run();
    }
  });
}

/**
 * Undoes finishing: the current read-through, which must be read, gets
 * `status` again, loses its finish date and the final entry finishing added.
 */
export function reopen(
  db: Db,
  userId: string,
  bookId: string,
  status: "want" | "reading",
  { ifCurrent }: Pick<Replay, "ifCurrent"> = {},
) {
  db.transaction((tx) => {
    const found = findBook(tx, bookId);
    const [current] = readThroughs(tx, userId, bookId);
    // Already applied: the client sent the same change again.
    if (
      ifCurrent &&
      current?.id === ifCurrent.id &&
      current.status === status
    ) {
      return;
    }
    assertSeen(current, ifCurrent);
    if (current?.status !== "read") {
      throw new ApiError(409, "not_finished", "The book is not finished");
    }
    deleteFinalEntry(tx, current, found);
    tx.update(reading)
      .set({ status, endedOn: null, ...noReview })
      .where(eq(reading.id, current.id))
      .run();
  });
}

/**
 * Sets, changes or clears (null) the rating, the note or both of a
 * read-through: the one `readingId` names, or else the current one, which
 * `ifCurrent` must match. A field left out (undefined) stays as it is. Only a
 * finished or abandoned read-through has a review. The note is trimmed, and a
 * blank one is none.
 */
export function setReview(
  db: Db,
  userId: string,
  bookId: string,
  input: {
    rating?: number | null;
    note?: string | null;
    readingId?: string;
  } & Pick<Replay, "ifCurrent">,
) {
  db.transaction((tx) => {
    findBook(tx, bookId);
    let target: { id: string; status: string } | undefined;
    if (input.readingId) {
      if (!belongsTo(readThroughOwner(tx, input.readingId), userId, bookId)) {
        throw readingChanged();
      }
      target = tx
        .select({ id: reading.id, status: reading.status })
        .from(reading)
        .where(eq(reading.id, input.readingId))
        .get();
    } else {
      const [current] = readThroughs(tx, userId, bookId);
      assertSeen(current, input.ifCurrent);
      target = current;
    }
    if (target?.status !== "read" && target?.status !== "abandoned") {
      throw new ApiError(
        409,
        "not_finished",
        "Only a finished or abandoned book has a review",
      );
    }
    const changes = {
      ...(input.rating !== undefined && { rating: input.rating }),
      ...(input.note !== undefined && { note: input.note?.trim() || null }),
    };
    if (Object.keys(changes).length === 0) return;
    tx.update(reading).set(changes).where(eq(reading.id, target.id)).run();
  });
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
      tx.update(reading)
        .set({ status: "read", endedOn: input.date })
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
      .set(own)
      .where(eq(readingProgress.id, input.id))
      .run();
  } else {
    tx.insert(readingProgress)
      .values({ id: input.id, readingId, date, ...own })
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

/**
 * Removes the current read-through with its progress, so an earlier one
 * becomes current again. Deletes the book when nothing refers to it any more.
 */
export async function clearStatus(
  db: Db,
  paths: Paths,
  userId: string,
  bookId: string,
) {
  const { kept, coverPath } = db.transaction((tx) => {
    findBook(db, bookId);
    const [current] = readThroughs(db, userId, bookId);
    if (!current) throw new ApiError(404, "not_found", "No reading status");
    tx.delete(reading).where(eq(reading.id, current.id)).run();
    return deleteUnreferencedBook(tx, bookId);
  });
  if (coverPath) await deleteCoverFiles(paths, coverPath);
  return { bookKept: kept };
}

/** The other household members' current status for a book. */
export function householdReading(db: Db, userId: string, bookId: string) {
  findBook(db, bookId);
  const rows = db
    .select({
      userId: reading.userId,
      name: user.name,
      status: reading.status,
      startedOn: reading.startedOn,
      endedOn: reading.endedOn,
      rating: reading.rating,
      note: reading.note,
    })
    .from(reading)
    .innerJoin(user, eq(user.id, reading.userId))
    .where(eq(reading.bookId, bookId))
    .orderBy(asc(user.name), desc(reading.createdAt), desc(reading.id))
    .all();
  const seen = new Set([userId]);
  return rows
    .filter((row) => !seen.has(row.userId) && seen.add(row.userId))
    .map(({ userId: id, name, ...status }) => ({
      user: { id, name },
      ...status,
    }));
}

const listColumns = {
  id: reading.id,
  status: reading.status,
  startedOn: reading.startedOn,
  endedOn: reading.endedOn,
  rating: reading.rating,
  note: reading.note,
  createdAt: reading.createdAt,
  ...latestEntry,
  inLibrary: owned.mapWith(Boolean),
  borrowedFrom,
  bookId: book.id,
  title: book.title,
  authors: book.authors,
  pageCount: book.pageCount,
  duration: book.duration,
  coverPath: book.coverPath,
  audiobookFileId,
  epubFileId,
  audiobookOnly: audiobookOnly(sql.raw('"reading"."book_id"')).mapWith(Boolean),
};

const readingList = (db: Db) =>
  db
    .select(listColumns)
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId));

type ListRow = ReturnType<ReturnType<typeof readingList>["all"]>[number];

const toItem = ({
  bookId,
  title,
  authors,
  pageCount,
  duration,
  coverPath,
  audiobookFileId,
  epubFileId,
  audiobookOnly,
  createdAt: _,
  ...rest
}: ListRow) => ({
  ...rest,
  book: {
    id: bookId,
    title,
    authors,
    pageCount,
    duration,
    ...coverUrls(bookId, coverPath),
    audiobookFileId,
    epubFileId,
    audiobookOnly,
  },
});

/** The books the user is reading now, most recently started first. */
export function listCurrent(db: Db, userId: string) {
  return readingList(db)
    .where(and(eq(reading.userId, userId), eq(reading.status, "reading")))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all()
    .map(toItem);
}

type PageQuery = { cursor?: string; limit: number };

/** A page of read-throughs sorted newest first by `sortBy`, with the total. */
function pageOf(
  db: Db,
  where: SQL | undefined,
  sortBy: typeof reading.createdAt | typeof reading.endedOn,
  { cursor, limit }: PageQuery,
  nullableSort = false,
) {
  const total =
    db.select({ n: count() }).from(reading).where(where).get()?.n ?? 0;
  let after: SQL | undefined;
  if (cursor) {
    if (sortBy === reading.createdAt) {
      const [value, id] = decodeCursor(cursor, ["number", "string"]);
      after = or(
        lt(reading.createdAt, value),
        and(eq(reading.createdAt, value), lt(reading.id, id)),
      );
    } else if (nullableSort) {
      const [value, id] = decodeCursor(cursor, ["string?", "string"]);
      after =
        value === null
          ? and(isNull(reading.endedOn), lt(reading.id, id))
          : or(
              isNull(reading.endedOn),
              lt(reading.endedOn, value),
              and(eq(reading.endedOn, value), lt(reading.id, id)),
            );
    } else {
      const [value, id] = decodeCursor(cursor, ["string", "string"]);
      after = or(
        lt(reading.endedOn, value),
        and(eq(reading.endedOn, value), lt(reading.id, id)),
      );
    }
  }
  const orderBy = nullableSort
    ? [asc(sql`(${sortBy} is null)`), desc(sortBy), desc(reading.id)]
    : [desc(sortBy), desc(reading.id)];
  const rows = readingList(db)
    .where(and(where, after))
    .orderBy(...orderBy)
    .limit(limit + 1)
    .all();
  const page = toPage(rows, limit, (row) => [
    sortBy === reading.endedOn
      ? nullableSort
        ? row.endedOn
        : (row.endedOn ?? "")
      : row.createdAt,
    row.id,
  ]);
  return { items: page.items.map(toItem), nextCursor: page.nextCursor, total };
}

/**
 * Books the user wants to read. "Within reach" means the household owns a
 * copy or an e-book file or has borrowed the book; everything else is the
 * wishlist.
 */
export function listWanted(
  db: Db,
  userId: string,
  reach: "within" | "wishlist",
  query: PageQuery,
) {
  const withinReach = or(owned, borrowed);
  return pageOf(
    db,
    and(
      eq(reading.userId, userId),
      eq(reading.status, "want"),
      reach === "within" ? withinReach : not(withinReach as SQL),
    ),
    reading.createdAt,
    query,
  );
}

/** Finished read-throughs, of one year or without a date. */
export function listFinished(
  db: Db,
  userId: string,
  year: number | "undated",
  query: PageQuery,
) {
  const mine = and(eq(reading.userId, userId), eq(reading.status, "read"));
  return year === "undated"
    ? pageOf(db, and(mine, isNull(reading.endedOn)), reading.createdAt, query)
    : pageOf(
        db,
        and(mine, like(reading.endedOn, `${String(year).padStart(4, "0")}-%`)),
        reading.endedOn,
        query,
      );
}

export function listAbandoned(db: Db, userId: string, query: PageQuery) {
  return pageOf(
    db,
    and(eq(reading.userId, userId), eq(reading.status, "abandoned")),
    reading.endedOn,
    query,
    true,
  );
}

export const activityKinds = [
  "started",
  "finished",
  "abandoned",
  "added",
] as const;

export type ActivityKind = (typeof activityKinds)[number];

/** Ordering within the same day (newest first): finished > abandoned > started > added. */
const kindRank: Record<ActivityKind, number> = {
  finished: 4,
  abandoned: 3,
  started: 2,
  added: 1,
};

function isActivityKind(value: string): value is ActivityKind {
  return value in kindRank;
}

const activityCte = (day: SQL) => sql`
  with activity as (
    select
      "reading"."id" as "id",
      'started' as "kind",
      2 as "kind_rank",
      "reading"."started_on" as "day",
      null as "at",
      "reading"."user_id" as "user_id",
      "reading"."book_id" as "book_id",
      1 as "book_count",
      null as "rating",
      null as "note"
    from "reading"
    where "reading"."started_on" is not null

    union all

    select
      "reading"."id" as "id",
      'finished' as "kind",
      4 as "kind_rank",
      "reading"."ended_on" as "day",
      null as "at",
      "reading"."user_id" as "user_id",
      "reading"."book_id" as "book_id",
      1 as "book_count",
      "reading"."rating" as "rating",
      "reading"."note" as "note"
    from "reading"
    where "reading"."status" = 'read' and "reading"."ended_on" is not null

    union all

    select
      "reading"."id" as "id",
      'abandoned' as "kind",
      3 as "kind_rank",
      "reading"."ended_on" as "day",
      null as "at",
      "reading"."user_id" as "user_id",
      "reading"."book_id" as "book_id",
      1 as "book_count",
      "reading"."rating" as "rating",
      "reading"."note" as "note"
    from "reading"
    where "reading"."status" = 'abandoned' and "reading"."ended_on" is not null

    union all

    select
      "book"."created_by" || ':' || ${day} as "id",
      'added' as "kind",
      1 as "kind_rank",
      ${day} as "day",
      max("book"."created_at") as "at",
      "book"."created_by" as "user_id",
      null as "book_id",
      count(*) as "book_count",
      null as "rating",
      null as "note"
    from "book"
    where "book"."created_by" is not null
    group by "book"."created_by", ${day}
  )
`;

const addedPreviewLimit = 4;

type ActivityRow = {
  id: string;
  kind: ActivityKind;
  day: string;
  at: number | null;
  userId: string;
  userName: string;
  bookId: string | null;
  title: string | null;
  authors: string | null;
  coverPath: string | null;
  bookCount: number;
  rating: number | null;
  note: string | null;
};

type AddedPreviewRow = {
  userId: string;
  day: string;
  id: string;
  title: string;
  authors: string;
  coverPath: string | null;
};

/**
 * The preview books of the given `added` events in one statement, at most
 * `addedPreviewLimit` each, newest first, keyed by `userId:day`.
 */
function addedBooksFor(
  db: Db,
  events: { userId: string; day: string }[],
  dayOf: SQL,
) {
  const previews = new Map<
    string,
    {
      id: string;
      title: string;
      authors: string[];
      thumbnailUrl: string | null;
    }[]
  >();
  if (events.length === 0) return previews;
  const pairs = sql.join(
    events.map(({ userId, day }) => sql`(${userId}, ${day})`),
    sql`, `,
  );
  const rows = db.all<AddedPreviewRow>(sql`
    with ranked as (
      select
        "book"."created_by" as "userId",
        ${dayOf} as "day",
        "book"."id" as "id",
        "book"."title" as "title",
        "book"."authors" as "authors",
        "book"."cover_path" as "coverPath",
        row_number() over (
          partition by "book"."created_by", ${dayOf}
          order by "book"."created_at" desc, "book"."id" desc
        ) as "rn"
      from "book"
      where "book"."created_by" is not null
        and ("book"."created_by", ${dayOf}) in (values ${pairs})
    )
    select "userId", "day", "id", "title", "authors", "coverPath"
    from ranked
    where "rn" <= ${addedPreviewLimit}
    order by "userId", "day", "rn"
  `);
  for (const row of rows) {
    const key = `${row.userId}:${row.day}`;
    const list = previews.get(key) ?? [];
    list.push({
      id: row.id,
      title: row.title,
      authors: JSON.parse(row.authors) as string[],
      thumbnailUrl: coverUrls(row.id, row.coverPath).thumbnailUrl,
    });
    previews.set(key, list);
  }
  return previews;
}

/** The total only needs its own statement when a cursor leaves no row to carry it. */
function countActivity(db: Db, dayOf: SQL) {
  return (
    db.get<{ n: number }>(
      sql`${activityCte(dayOf)} select count(*) as "n" from activity`,
    )?.n ?? 0
  );
}

/**
 * Household reading activity (started, finished, abandoned, added), newest
 * first. Multiple books added by the same person on the same day are grouped
 * into one event. Ordered by day, then kind, then id for a stable cursor.
 */
export function listHouseholdActivity(
  db: Db,
  userId: string,
  { cursor, limit, timeZone }: PageQuery & { timeZone?: string },
) {
  const day = addedDay(db, timeZone);
  let after = sql``;
  if (cursor) {
    const [day, kind, id] = decodeCursor(cursor, [
      "string",
      "string",
      "string",
    ]);
    if (!isActivityKind(kind)) {
      throw new ApiError(400, "bad_request", "Invalid cursor");
    }
    const rank = kindRank[kind];
    after = sql`where ("a"."day", "a"."kind_rank", "a"."id") < (${day}, ${rank}, ${id})`;
  }
  const rows = db.all<ActivityRow & { total: number }>(sql`
    ${activityCte(day)}
    select
      "a"."id" as "id",
      "a"."kind" as "kind",
      "a"."day" as "day",
      "a"."at" as "at",
      "a"."user_id" as "userId",
      "user"."name" as "userName",
      "a"."book_id" as "bookId",
      "book"."title" as "title",
      "book"."authors" as "authors",
      "book"."cover_path" as "coverPath",
      "a"."book_count" as "bookCount",
      "a"."rating" as "rating",
      "a"."note" as "note",
      (select count(*) from activity) as "total"
    from activity as "a"
    inner join "user" on "user"."id" = "a"."user_id"
    left join "book" on "book"."id" = "a"."book_id"
    ${after}
    order by "a"."day" desc, "a"."kind_rank" desc, "a"."id" desc
    limit ${limit + 1}
  `);
  const page = toPage(rows, limit, (row) => [row.day, row.kind, row.id]);
  const previews = addedBooksFor(
    db,
    page.items.filter((row) => row.kind === "added"),
    day,
  );
  return {
    items: page.items.map((row) => {
      const books =
        row.kind === "added"
          ? (previews.get(`${row.userId}:${row.day}`) ?? [])
          : [
              {
                id: row.bookId ?? "",
                title: row.title ?? "",
                authors: JSON.parse(row.authors ?? "[]") as string[],
                thumbnailUrl: coverUrls(row.bookId ?? "", row.coverPath)
                  .thumbnailUrl,
              },
            ];
      const [first] = books;
      return {
        id: row.id,
        kind: row.kind,
        day: row.day,
        at: row.at,
        own: row.userId === userId,
        user: { id: row.userId, name: row.userName },
        book: first ?? {
          id: "",
          title: "",
          authors: [],
          thumbnailUrl: null,
        },
        books,
        bookCount: row.bookCount,
        rating: row.rating,
        note: row.note,
      };
    }),
    nextCursor: page.nextCursor,
    total: rows[0]?.total ?? countActivity(db, day),
  };
}

/** Books other household members are reading now, most recently started first. */
export function listHouseholdCurrent(db: Db, userId: string) {
  return db
    .select({
      id: reading.id,
      startedOn: reading.startedOn,
      userId: user.id,
      userName: user.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
    })
    .from(reading)
    .innerJoin(user, eq(user.id, reading.userId))
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(and(eq(reading.status, "reading"), ne(reading.userId, userId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all()
    .map((row) => ({
      id: row.id,
      startedOn: row.startedOn,
      user: { id: row.userId, name: row.userName },
      book: {
        id: row.bookId,
        title: row.title,
        authors: row.authors,
        thumbnailUrl: coverUrls(row.bookId, row.coverPath).thumbnailUrl,
      },
    }));
}
