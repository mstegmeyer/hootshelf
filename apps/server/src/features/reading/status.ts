import {
  finishedFormat,
  type LatestEntry,
  latestDay,
  ownedFormats,
  type ReadFormat,
  shownReview,
  startsNewReadThrough,
} from "@hootshelf/core";
import {
  and,
  type Column,
  desc,
  eq,
  gte,
  isNull,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import {
  book,
  bookFile,
  copy,
  loan,
  reading,
  readingProgress,
} from "../../db/schema.ts";
import { deleteCoverFiles } from "../books/covers.ts";
import { findBook } from "../books/find.ts";
import {
  deleteUnreferencedBook,
  isOwned,
  updateBook,
} from "../books/service.ts";
import { latestEntry, latestFirst, latestIsAutomatic } from "./share.ts";

/** The statuses a user picks directly; "read" is set by finishing. */
export type ActiveStatus = "want" | "reading" | "abandoned";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** A review belongs to a finished or abandoned read-through only. */
const noReview = { rating: null, note: null };

export const readingChanged = () =>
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
export function readThroughs(db: Db | Tx, userId: string, bookId: string) {
  return db
    .select()
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all();
}

export const owner = { userId: reading.userId, bookId: reading.bookId };

export const readThroughOwner = (db: Db | Tx, id: string) =>
  db.select(owner).from(reading).where(eq(reading.id, id)).get();

export const belongsTo = (
  found: Owner | undefined,
  userId: string,
  bookId: string,
) => found?.userId === userId && found.bookId === bookId;

/**
 * Whether the row with a client-made id already exists for this user and
 * book, which makes the request that creates it a replay. The id on anyone
 * else's row is a conflict.
 */
export function isReplay(
  found: Owner | undefined,
  userId: string,
  bookId: string,
) {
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

export const borrowed = sql`exists (select 1 from "loan" where "loan"."book_id" = "reading"."book_id" and "loan"."direction" = 'borrowed' and "loan"."ended_on" is null)`;

/** Who the household has a book on a borrowed loan from now. */
export const borrowedFrom = (bookId: SQL | string) =>
  sql<
    string | null
  >`(select "contact"."name" from "loan" join "contact" on "contact"."id" = "loan"."contact_id" where "loan"."book_id" = ${bookId} and "loan"."direction" = 'borrowed' and "loan"."ended_on" is null order by "loan"."started_on" desc, "loan"."id" limit 1)`;

/** The format a read-through of the book gets when it is finished. */
export function formatOnFinish(
  tx: Tx,
  bookId: string,
  latest: LatestEntry | null,
): ReadFormat | null {
  return finishedFormat(
    latest,
    ownedFormats({
      copies: tx
        .select({ id: copy.id })
        .from(copy)
        .where(eq(copy.bookId, bookId))
        .all(),
      files: tx
        .select({ format: bookFile.format })
        .from(bookFile)
        .where(eq(bookFile.bookId, bookId))
        .all(),
      borrowed:
        tx
          .select({ id: loan.id })
          .from(loan)
          .where(
            and(
              eq(loan.bookId, bookId),
              eq(loan.direction, "borrowed"),
              isNull(loan.endedOn),
            ),
          )
          .get() !== undefined,
    }),
  );
}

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
          ...shownReview(current),
          format: current.format,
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
      format: r.format,
    })),
    onWishlist,
    borrowedFrom:
      db
        .select({ name: borrowedFrom(bookId) })
        .from(book)
        .where(eq(book.id, bookId))
        .get()?.name ?? null,
  };
}

/** A new row must sort after the current one even within the same millisecond. */
const nextCreatedAt = (clock: Clock, current?: { createdAt: number }) =>
  Math.max(clock.now(), (current?.createdAt ?? 0) + 1);

export function assertDateOrder(
  startedOn: string | null,
  endedOn: string | null,
) {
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
export function assertNotInFuture(clock: Clock, date: string | null) {
  if (date !== null && date > latestDay(clock.now())) {
    throw new ApiError(400, "day_in_future", "A day cannot be in the future");
  }
}

/**
 * `date` is the day of the change in the reader's calendar, which starting to
 * read and abandoning record; `want` records none. A read-through that goes on
 * keeps its review, hidden until it ends: a stale one can be changed then, a
 * lost one not brought back.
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
        .set({ status, startedOn, endedOn })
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
export function completePageCount(
  db: Db,
  found: { id: string; pageCount: number | null },
  pageCount: number | undefined,
) {
  if (found.pageCount !== null || !pageCount) return found.pageCount;
  updateBook(db, found.id, { pageCount });
  return pageCount;
}

/** Saves the audiobook's length on a book that has none yet. */
export function completeDuration(
  db: Db,
  found: { id: string; duration: number | null },
  duration: number | undefined,
) {
  if (found.duration !== null || !duration) return found.duration;
  updateBook(db, found.id, { duration });
  return duration;
}

export type Totals = { pageCount: number | null; duration: number | null };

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

const latestOfReadThrough = (tx: Tx, id: string) =>
  tx
    .select({ ...latestEntry, automatic: latestIsAutomatic })
    .from(reading)
    .where(eq(reading.id, id))
    .get() ?? null;

/**
 * Marks the book as read on `date` (null: the user does not remember). On a
 * book already read this changes the finish date and keeps the format;
 * otherwise a read-through without one gets `format`, or what `formatOnFinish`
 * finds. With a date and a known total the read-through ends with a progress
 * entry at the end of the book, in the unit of its latest entry. `pageCount`
 * and `duration` are saved on a book that has none yet.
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
    /** What the caller knows; only KOReader does. */
    format?: ReadFormat;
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
    // The unit the book was finished in outlives the final entry that holds it.
    let marked: LatestEntry | null = null;
    if (!current) {
      id = tx
        .insert(reading)
        .values({
          id: input.id,
          userId,
          bookId,
          status: "read",
          endedOn: input.date,
          format: input.format ?? formatOnFinish(tx, bookId, null),
          createdAt: clock.now(),
          updatedAt: clock.now(),
        })
        .returning({ id: reading.id })
        .get().id;
    } else {
      id = current.id;
      // The final entry follows the finish date when that changes.
      if (current.status === "read") {
        marked = latestOfReadThrough(tx, id);
        deleteFinalEntry(tx, current, { pageCount, duration });
      }
      tx.update(reading)
        .set({
          status: "read",
          endedOn: input.date,
          ...(current.status !== "read" && {
            format:
              current.format ??
              input.format ??
              formatOnFinish(tx, bookId, latestOfReadThrough(tx, id)),
          }),
        })
        .where(eq(reading.id, id))
        .run();
    }
    if (!input.date) return;
    const latest = latestOfReadThrough(tx, id);
    const listenedOnly = tx
      .select({ only: audiobookOnly(bookId).mapWith(Boolean) })
      .from(book)
      .where(eq(book.id, bookId))
      .get()?.only;
    const last = marked?.page != null || marked?.time != null ? marked : latest;
    const unit =
      last?.time != null ||
      (last?.page == null &&
        (!pageCount ||
          listenedOnly ||
          // No entry is left to say it, but the read-through was heard.
          (current?.format === "audiobook" && !!duration)))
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
 * On `reading` it keeps its review, hidden until it is finished again. On
 * `want` it loses that and its format too, or the next finish would keep that
 * guess.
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
      .set({
        status,
        endedOn: null,
        ...(status === "want" && { ...noReview, format: null }),
      })
      .where(eq(reading.id, current.id))
      .run();
  });
}

/**
 * Sets, changes or clears (null) the rating, the note and the format of a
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
    format?: ReadFormat | null;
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
      ...(input.format !== undefined && { format: input.format }),
    };
    if (Object.keys(changes).length === 0) return;
    tx.update(reading).set(changes).where(eq(reading.id, target.id)).run();
  });
}

/**
 * Removes the current read-through with its progress, so an earlier one
 * becomes current again. Deletes the book when nothing refers to it any more.
 * With `seen`, only that read-through while it has that status: a client may
 * wait before it sends this, and what came since then stays.
 */
export async function clearStatus(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  bookId: string,
  seen: { readingId?: string; status?: string } = {},
) {
  const { kept, coverPath } = db.transaction((tx) => {
    findBook(db, bookId);
    const [current] = readThroughs(db, userId, bookId);
    if (!current) throw new ApiError(404, "not_found", "No reading status");
    const { readingId = current.id, status = current.status } = seen;
    if (readingId !== current.id || status !== current.status) {
      throw readingChanged();
    }
    tx.delete(reading).where(eq(reading.id, current.id)).run();
    return deleteUnreferencedBook(tx, bookId, clock);
  });
  if (coverPath) await deleteCoverFiles(paths, coverPath);
  return { bookKept: kept };
}
