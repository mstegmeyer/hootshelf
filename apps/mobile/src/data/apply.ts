// Applies a queued change to the local copy as the server would; queue.ts calls
// it when a change is made and queue-send.ts again after a pull.

import {
  audiobookOnly,
  endsBeforeStart,
  finishedFormat,
  finishesBook,
  fold,
  type LatestEntry,
  ownedFormats,
  placeWanted,
  raisesProgress,
  startsNewReadThrough,
} from "@hootshelf/core";
import { and, eq, gte, inArray, isNull, or } from "drizzle-orm";
import {
  activeLoan,
  completeDuration,
  completePageCount,
  currentReading,
  deleteEntry,
  findBook,
  highestPage,
  isBeyondEnd,
  isReviewable,
  isSeen,
  lentAmong,
  noReview,
  ownEntry,
  progressOf,
  readingOwner,
  totalsFor,
  wantedBooks,
} from "./queue-lookups.ts";
import type { Change, ContactInput, Of } from "./queue-types.ts";
import {
  audioChapter,
  audioTrack,
  book,
  bookFile,
  bookIdentifier,
  contact,
  copy,
  type LocalDb,
  loan,
  location,
  mark,
  reading,
  readingGoal,
  readingProgress,
  series,
} from "./schema.ts";
import { latestEntry, latestIsAutomatic } from "./share.ts";

// The apply functions follow the server's rules step by step. Where the
// server would refuse, or the change is already in the data, they change
// nothing: running them again is always safe, and a change that no longer
// fits stays queued for the server to judge. Only the moves of wanted books
// are not safe on the order they led to (`reapplyKeepingOrder`).

function applyStatus(
  db: LocalDb,
  { intent, refs, userId, queuedAt }: Of<"status">,
) {
  if (!findBook(db, refs.bookId) || readingOwner(db, intent.id)) return;
  const current = currentReading(db, userId, refs.bookId);
  if (
    intent.ifCurrent &&
    current?.id === intent.ifCurrent.id &&
    current.status === intent.status
  ) {
    return;
  }
  if (!isSeen(current, intent.ifCurrent)) return;
  if (startsNewReadThrough(current, intent.status)) {
    if (current?.status === "read" && intent.status === "abandoned") return;
    db.insert(reading)
      .values({
        id: intent.id,
        userId,
        bookId: refs.bookId,
        status: intent.status,
        startedOn: intent.status === "reading" ? intent.date : null,
        endedOn: intent.status === "abandoned" ? intent.date : null,
        createdAt: Math.max(queuedAt, (current?.createdAt ?? 0) + 1),
      })
      .run();
  } else if (current && current.status !== intent.status) {
    const startedOn =
      intent.status === "reading"
        ? (current.startedOn ?? intent.date)
        : current.startedOn;
    const endedOn = intent.status === "abandoned" ? intent.date : null;
    if (endsBeforeStart(startedOn, endedOn)) return;
    db.update(reading)
      .set({ status: intent.status, startedOn, endedOn })
      .where(eq(reading.id, current.id))
      .run();
  }
}

function applyProgress(db: LocalDb, change: Of<"progress">) {
  const { intent, refs, userId } = change;
  const found = findBook(db, refs.bookId);
  if (!found) return;
  const recorded = db
    .select({
      readingId: readingProgress.readingId,
      date: readingProgress.date,
      page: readingProgress.page,
    })
    .from(readingProgress)
    .where(eq(readingProgress.id, intent.id))
    .get();
  if (intent.automatic)
    return applyAutomaticProgress(db, found, recorded, change);
  if (recorded) return;
  const owner = readingOwner(db, intent.readingId);
  if (owner?.userId !== userId || owner.bookId !== refs.bookId) return;
  const totals = totalsFor(found, intent);
  if (isInvalidEntry(intent, totals)) return;
  // The last page finishes the book, as the server's `addProgress` does.
  const current = currentReading(db, userId, refs.bookId);
  const finishes =
    current?.id === intent.readingId &&
    current.status === "reading" &&
    finishesBook(intent.page, totals.pageCount);
  if (finishes && endsBeforeStart(current?.startedOn ?? null, intent.date)) {
    return;
  }
  completePageCount(db, found, intent.pageCount);
  completeDuration(db, found, intent.duration);
  db.insert(readingProgress)
    .values({
      id: intent.id,
      readingId: intent.readingId,
      date: intent.date,
      page: intent.page ?? null,
      time: intent.time ?? null,
      automatic: false,
    })
    .run();
  if (finishes) {
    // The entry just typed is the latest, and a page typed by hand.
    const format =
      current.format ??
      formatOnFinish(db, refs.bookId, {
        page: intent.page ?? null,
        time: null,
        automatic: false,
      });
    db.update(reading)
      .set({ status: "read", endedOn: intent.date, format })
      .where(eq(reading.id, intent.readingId))
      .run();
  }
}

/** Whether the server would refuse the entry: beyond the end, or a time on a book with no length. */
const isInvalidEntry = (
  entry: { page?: number; time?: number },
  totals: { pageCount: number | null; duration: number | null },
) =>
  isBeyondEnd(entry, totals) || (entry.time !== undefined && !totals.duration);

/** The server's rule for `automatic`: the entry is raised, never lowered, never behind a later day. */
function applyAutomaticProgress(
  db: LocalDb,
  found: {
    id: string;
    pageCount: number | null;
    duration: number | null;
  },
  recorded:
    | { readingId: string; date: string; page: number | null }
    | undefined,
  { intent, refs, userId }: Of<"progress">,
) {
  const readingId = recorded?.readingId ?? intent.readingId;
  const owner = readingOwner(db, readingId);
  if (owner?.userId !== userId || owner.bookId !== refs.bookId) return;
  const totals = totalsFor(found, intent);
  if (isInvalidEntry(intent, totals)) return;
  if (recorded && (recorded.page !== null) !== (intent.page !== undefined)) {
    return;
  }
  const date = recorded?.date ?? intent.date;
  const entry = { page: intent.page ?? null, time: intent.time ?? null };
  if (!raisesProgress(progressOf(db, readingId), { date, ...entry }, totals)) {
    return;
  }
  completePageCount(db, found, intent.pageCount);
  completeDuration(db, found, intent.duration);
  if (recorded) {
    db.update(readingProgress)
      .set({ ...entry, automatic: true })
      .where(eq(readingProgress.id, intent.id))
      .run();
  } else {
    db.insert(readingProgress)
      .values({ id: intent.id, readingId, date, ...entry, automatic: true })
      .run();
  }
}

/** The copies and files the household has of a book. */
function formsOf(db: LocalDb, bookId: string) {
  const copies = db
    .select({ id: copy.id })
    .from(copy)
    .where(eq(copy.bookId, bookId))
    .all();
  const files = db
    .select({ format: bookFile.format })
    .from(bookFile)
    .where(eq(bookFile.bookId, bookId))
    .all();
  return { copies, files };
}

/** The format a read-through of the book gets when it is finished. */
function formatOnFinish(
  db: LocalDb,
  bookId: string,
  latest: LatestEntry | null,
) {
  const borrowed = db
    .select({ id: loan.id })
    .from(loan)
    .where(
      and(
        eq(loan.bookId, bookId),
        eq(loan.direction, "borrowed"),
        isNull(loan.endedOn),
      ),
    )
    .get();
  return finishedFormat(
    latest,
    ownedFormats({ ...formsOf(db, bookId), borrowed: borrowed !== undefined }),
  );
}

/**
 * Deletes the entry finishing added to a read-through, as the server's
 * `deleteFinalEntry`: dated its finish date, at or beyond the last page or
 * the end of the audio. Earlier entries stay.
 */
function deleteFinalEntry(
  db: LocalDb,
  readThrough: { id: string; endedOn: string | null },
  {
    pageCount,
    duration,
  }: { pageCount: number | null; duration: number | null },
) {
  if (!readThrough.endedOn || !(pageCount || duration)) return;
  db.delete(readingProgress)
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

function applyFinish(
  db: LocalDb,
  { intent, refs, userId, queuedAt }: Of<"finish">,
) {
  const found = findBook(db, refs.bookId);
  if (!found || readingOwner(db, intent.id)) return;
  const current = currentReading(db, userId, refs.bookId);
  const seen = intent.ifCurrent;
  if (
    seen &&
    current?.id === seen.id &&
    current.status === "read" &&
    current.endedOn === intent.date
  ) {
    return;
  }
  if (!isSeen(current, seen)) return;
  if (current && endsBeforeStart(current.startedOn, intent.date)) return;
  const pageCount = completePageCount(db, found, intent.pageCount);
  const { duration } = found;
  const readingId = current?.id ?? intent.id;
  const latestSoFar = () =>
    db
      .select({ ...latestEntry, automatic: latestIsAutomatic })
      .from(reading)
      .where(eq(reading.id, readingId))
      .get() ?? null;
  // The unit the book was finished in outlives the final entry that holds it.
  let marked: LatestEntry | null = null;
  if (!current) {
    db.insert(reading)
      .values({
        id: intent.id,
        userId,
        bookId: refs.bookId,
        status: "read",
        startedOn: null,
        endedOn: intent.date,
        format: formatOnFinish(db, refs.bookId, null),
        createdAt: queuedAt,
      })
      .run();
  } else {
    // The final entry follows the finish date when that changes.
    if (current.status === "read") {
      marked = latestSoFar();
      deleteFinalEntry(db, current, { pageCount, duration });
    }
    db.update(reading)
      .set({
        status: "read",
        endedOn: intent.date,
        ...(current.status !== "read" && {
          format:
            current.format ?? formatOnFinish(db, refs.bookId, latestSoFar()),
        }),
      })
      .where(eq(reading.id, readingId))
      .run();
  }
  if (!intent.date) return;
  const latest = latestSoFar();
  const last = marked?.page != null || marked?.time != null ? marked : latest;
  const unit =
    last?.time != null ||
    (last?.page == null &&
      (!pageCount ||
        audiobookOnly(formsOf(db, refs.bookId)) ||
        // No entry is left to say it, but the read-through was heard.
        (current?.format === "audiobook" && !!duration)))
      ? "time"
      : "page";
  const total = unit === "time" ? duration : pageCount;
  if (!total) return;
  const reached = unit === "time" ? latest?.time : latest?.page;
  if (reached == null || reached < total) {
    db.insert(readingProgress)
      .values({
        id: refs.progressId,
        readingId,
        date: intent.date,
        [unit === "time" ? "time" : "page"]: total,
        automatic: false,
      })
      .run();
  }
}

function applyReview(db: LocalDb, { intent, refs, userId }: Of<"review">) {
  const owner = readingOwner(db, intent.readingId);
  if (owner?.userId !== userId || owner.bookId !== refs.bookId) return;
  if (!isReviewable(db, intent.readingId)) return;
  const changes = {
    ...(intent.rating !== undefined && { rating: intent.rating }),
    ...(intent.note !== undefined && { note: intent.note?.trim() || null }),
    ...(intent.format !== undefined && { format: intent.format }),
  };
  if (Object.keys(changes).length === 0) return;
  db.update(reading).set(changes).where(eq(reading.id, intent.readingId)).run();
}

function applyReopen(db: LocalDb, { intent, refs, userId }: Of<"reopen">) {
  const found = findBook(db, refs.bookId);
  if (!found) return;
  const current = currentReading(db, userId, refs.bookId);
  // Already applied, as the server sees a change sent again.
  if (current?.id === intent.ifCurrent.id && current.status === intent.status) {
    return;
  }
  if (!isSeen(current, intent.ifCurrent) || current?.status !== "read") return;
  deleteFinalEntry(db, current, found);
  db.update(reading)
    .set({
      status: intent.status,
      endedOn: null,
      ...(intent.status === "want" && { ...noReview, format: null }),
    })
    .where(eq(reading.id, current.id))
    .run();
}

/** The person a lend goes to, found or made as the server does. */
function lendContact(db: LocalDb, person: ContactInput, madeUpId?: string) {
  if ("id" in person) {
    return db
      .select({ id: contact.id })
      .from(contact)
      .where(eq(contact.id, person.id))
      .get()?.id;
  }
  const folded = fold(person.name);
  const known = db
    .select({ id: contact.id, name: contact.name })
    .from(contact)
    .all()
    .find((c) => fold(c.name) === folded);
  if (known || !madeUpId) return known?.id;
  db.insert(contact).values({ id: madeUpId, name: person.name }).run();
  return madeUpId;
}

function applyLend(db: LocalDb, { intent, refs }: Of<"lend">) {
  const existing = db
    .select({ id: loan.id })
    .from(loan)
    .where(eq(loan.id, intent.id))
    .get();
  if (existing) return;
  const found = db
    .select({ bookId: copy.bookId })
    .from(copy)
    .where(eq(copy.id, intent.copyId))
    .get();
  if (!found || activeLoan(db, intent.copyId)) return;
  const contactId = lendContact(db, intent.contact, refs.contactId);
  if (!contactId) return;
  db.insert(loan)
    .values({
      id: intent.id,
      direction: "lent",
      bookId: found.bookId,
      copyId: intent.copyId,
      contactId,
      startedOn: intent.startedOn,
      endedOn: null,
      dueOn: intent.dueOn ?? null,
      note: intent.note,
    })
    .run();
}

/**
 * The server's rules for correcting a loan: no end or due day before the
 * start, and a person named the way lending names them.
 */
function applyEditLoan(db: LocalDb, { intent, refs }: Of<"editLoan">) {
  const found = db.select().from(loan).where(eq(loan.id, intent.loanId)).get();
  if (!found) return;
  const { startedOn, endedOn, dueOn, note } = { ...found, ...intent };
  const reopens = found.endedOn !== null && endedOn === null;
  if (reopens && found.copyId && activeLoan(db, found.copyId)) return;
  if (
    (endedOn !== null && endedOn < startedOn) ||
    (dueOn !== null && dueOn < startedOn)
  ) {
    return;
  }
  const contactId = intent.contact
    ? lendContact(db, intent.contact, refs.contactId)
    : found.contactId;
  if (!contactId) return;
  db.update(loan)
    .set({ contactId, startedOn, endedOn, dueOn, note })
    .where(eq(loan.id, intent.loanId))
    .run();
}

function applyReturn(db: LocalDb, { intent, refs }: Of<"return">) {
  const found = db
    .select({ startedOn: loan.startedOn, endedOn: loan.endedOn })
    .from(loan)
    .where(eq(loan.id, refs.loanId))
    .get();
  if (!found || found.endedOn !== null || intent.endedOn < found.startedOn) {
    return;
  }
  db.update(loan)
    .set({ endedOn: intent.endedOn })
    .where(eq(loan.id, refs.loanId))
    .run();
}

/** The server's rule for a book's page count: never below a logged page. */
function applyPageCount(db: LocalDb, { intent }: Of<"pageCount">) {
  if (!findBook(db, intent.bookId)) return;
  const highest = highestPage(db, intent.bookId);
  if (highest !== null && intent.pageCount < highest) return;
  db.update(book)
    .set({ pageCount: intent.pageCount })
    .where(eq(book.id, intent.bookId))
    .run();
}

/** Whether a read-through or a loan, returned or not, names the book. */
const isInHistories = (db: LocalDb, bookId: string) =>
  !!db
    .select({ id: reading.id })
    .from(reading)
    .where(eq(reading.bookId, bookId))
    .get() ||
  !!db.select({ id: loan.id }).from(loan).where(eq(loan.bookId, bookId)).get();

/** Whether the book still has a copy or a file. */
const isOwned = (db: LocalDb, bookId: string) =>
  !!db
    .select({ id: copy.id })
    .from(copy)
    .where(eq(copy.bookId, bookId))
    .get() ||
  !!db
    .select({ id: bookFile.id })
    .from(bookFile)
    .where(eq(bookFile.bookId, bookId))
    .get();

/**
 * The server's rule for removing books: nothing when one is unknown or has a
 * copy to remove lent out; otherwise their copies and files go, or those in
 * `only` that were not replaced since, and each book left with none that
 * nobody has read or borrowed goes with its ISBNs.
 */
function applyRemove(db: LocalDb, { intent }: Of<"remove">) {
  const { bookIds: ids, only } = intent;
  const known = db
    .select({ id: book.id })
    .from(book)
    .where(inArray(book.id, ids))
    .all();
  if (known.length !== new Set(ids).size || lentAmong(db, ids, only?.copyIds)) {
    return;
  }
  const files = db
    .select({ id: bookFile.id, createdAt: bookFile.createdAt })
    .from(bookFile)
    .where(inArray(bookFile.bookId, ids))
    .all()
    .filter(
      ({ id, createdAt }) =>
        !only ||
        only.files.some((f) => f.id === id && f.createdAt === createdAt),
    )
    .map((file) => file.id);
  if (files.length > 0) {
    db.delete(audioTrack).where(inArray(audioTrack.fileId, files)).run();
    db.delete(audioChapter).where(inArray(audioChapter.fileId, files)).run();
    db.delete(bookFile).where(inArray(bookFile.id, files)).run();
  }
  db.delete(copy)
    .where(
      and(inArray(copy.bookId, ids), only && inArray(copy.id, only.copyIds)),
    )
    .run();
  for (const id of ids) {
    if (isInHistories(db, id) || isOwned(db, id) || isMarked(db, id)) continue;
    db.delete(bookIdentifier).where(eq(bookIdentifier.bookId, id)).run();
    const gone = db
      .delete(book)
      .where(eq(book.id, id))
      .returning({ seriesId: book.seriesId })
      .get();
    if (gone?.seriesId) removeSeriesIfEmpty(db, gone.seriesId);
  }
}

function removeSeriesIfEmpty(db: LocalDb, seriesId: string) {
  const left = db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.seriesId, seriesId))
    .get();
  if (!left) db.delete(series).where(eq(series.id, seriesId)).run();
}

const isMarked = (db: LocalDb, bookId: string) =>
  db.select({ id: mark.id }).from(mark).where(eq(mark.bookId, bookId)).get() !==
  undefined;

/** As the server: sent again under the same id, the place stays. */
function applyMarkPut(db: LocalDb, { intent, queuedAt }: Of<"markPut">) {
  const { id, note: typed, kind, colour, shared, ...input } = intent;
  const note = typed?.trim() || null;
  const file = db
    .select({ id: bookFile.id })
    .from(bookFile)
    .where(
      and(eq(bookFile.bookId, input.bookId), eq(bookFile.format, input.format)),
    )
    .get();
  db.insert(mark)
    .values({
      ...input,
      id,
      note,
      kind: kind ?? "bookmark",
      colour: colour ?? null,
      shared: shared ?? false,
      fileId: file?.id ?? null,
      time: input.time ?? null,
      duration: input.duration ?? null,
      found: input.found ?? true,
      createdAt: queuedAt,
      updatedAt: queuedAt,
    })
    .onConflictDoUpdate({
      target: mark.id,
      set: {
        ...(typed !== undefined && { note }),
        // Only a highlight is sent with these.
        ...(colour && { colour }),
        ...(shared !== undefined && { shared }),
        updatedAt: queuedAt,
      },
    })
    .run();
}

function applyMarkDelete(db: LocalDb, { intent }: Of<"markDelete">) {
  db.delete(mark).where(eq(mark.id, intent.id)).run();
}

function applyGoal(db: LocalDb, { intent, userId }: Of<"goal">) {
  db.delete(readingGoal)
    .where(
      and(eq(readingGoal.userId, userId), eq(readingGoal.year, intent.year)),
    )
    .run();
  if (intent.books === null && intent.pages === null) return;
  db.insert(readingGoal)
    .values({
      id: intent.id,
      userId,
      year: intent.year,
      books: intent.books,
      pages: intent.pages,
    })
    .run();
}

function applyRemoveProgress(
  db: LocalDb,
  { intent, refs, userId }: Of<"removeProgress">,
) {
  const found = findBook(db, refs.bookId);
  const entry = found && ownEntry(db, userId, found.id, intent.id);
  if (found && entry) deleteEntry(db, userId, found, entry);
}

function applyMoveCopy(db: LocalDb, { intent }: Of<"moveCopy">) {
  const { copyId, locationId } = intent;
  if (
    locationId !== null &&
    !db.select().from(location).where(eq(location.id, locationId)).get()
  ) {
    return;
  }
  db.update(copy).set({ locationId }).where(eq(copy.id, copyId)).run();
}

function applyWantPlace(db: LocalDb, { intent, userId }: Of<"wantPlace">) {
  const list = wantedBooks(db, userId);
  const placed = placeWanted(list, intent.bookId, intent) ?? [];
  for (const { id, order } of placed) {
    db.update(reading)
      .set({ wantOrder: order })
      .where(eq(reading.id, id))
      .run();
  }
}

/** Applies a queued change to the local copy as the server would. */
export function applyChange(db: LocalDb, change: Change) {
  switch (change.kind) {
    case "status":
      return applyStatus(db, change);
    case "progress":
      return applyProgress(db, change);
    case "finish":
      return applyFinish(db, change);
    case "reopen":
      return applyReopen(db, change);
    case "review":
      return applyReview(db, change);
    case "lend":
      return applyLend(db, change);
    case "return":
      return applyReturn(db, change);
    case "pageCount":
      return applyPageCount(db, change);
    case "remove":
      return applyRemove(db, change);
    case "goal":
      return applyGoal(db, change);
    case "editLoan":
      return applyEditLoan(db, change);
    case "removeProgress":
      return applyRemoveProgress(db, change);
    case "markPut":
      return applyMarkPut(db, change);
    case "markDelete":
      return applyMarkDelete(db, change);
    case "moveCopy":
      return applyMoveCopy(db, change);
    case "wantPlace":
      return applyWantPlace(db, change);
    default: {
      const unhandled: never = change;
      return unhandled;
    }
  }
}
