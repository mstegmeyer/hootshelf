// Changes the user can make offline. Each is applied to the local copy at
// once and kept as an intent that sync.ts turns into the API call that makes
// it on the server. The local
// effect follows the rules of apps/server/src/features/reading/,
// features/loans/service.ts, features/books/service.ts and
// features/books/remove.ts with the same ids, so once the server accepted a
// change, the next pull brings the rows the phone already shows.

import {
  type Beside,
  dayEntry,
  endsBeforeStart,
  finishesBook,
  latestDay,
  maxBookBatch,
  maxContactName,
  maxDuration,
  maxGoalBooks,
  maxGoalPages,
  maxLoanNote,
  maxMarkNote,
  maxPages,
  maxReviewNote,
  parseEpubPlace,
  placeWanted,
  type ReadFormat,
  raisesProgress,
  readFormats,
  startsNewReadThrough,
  type UndoFinish,
} from "@hootshelf/core";
import { and, desc, eq, inArray } from "drizzle-orm";
import { applyChange } from "./apply.ts";
import { loadLocations, pathsOf } from "./locations.ts";
import { markPage } from "./marks.ts";
import {
  activeLoan,
  type Current,
  currentReading,
  deleteEntry,
  findBook,
  isBeyondEnd,
  isReviewable,
  isSeen,
  lentAmong,
  noReview,
  ownEntry,
  progressOf,
  readingOwner,
  reopensWithout,
  totalsFor,
  wantedBooks,
} from "./queue-lookups.ts";
import {
  reapplyKeepingOrder,
  rowOf,
  takeOut,
  waiting,
  waitingAutomatic,
} from "./queue-send.ts";
import {
  type ActiveStatus,
  asChange,
  type Change,
  type ContactInput,
  type Intents,
  type Kept,
  type NewChange,
  type Of,
  type Refs,
  type Reopened,
  type Seen,
} from "./queue-types.ts";
import { getMyReading } from "./reading.ts";
import {
  book,
  type ChangeKind,
  contact,
  copy,
  type LocalDb,
  loan,
  mark,
  queuedChange,
  reading,
  readingProgress,
  syncHash,
} from "./schema.ts";
import { dataChanged } from "./version.ts";

/** Who makes changes on this phone, and how ids are made for them. */
export type Actor = { userId: string; newId: () => string };

export type RefusalCode =
  /** The book, copy, loan or person is not in the local copy. */
  | "not_found"
  /** A date, page, name or note the server's checks reject. */
  | "invalid"
  /** Progress on a book the user is not reading. */
  | "not_reading"
  /** Progress past the book's page count. */
  | "beyond_last_page"
  /** A time past the book's length. */
  | "beyond_end"
  /** Abandoning a finished book. */
  | "finished"
  /** Undoing a finish on a book that is no longer marked as read. */
  | "not_finished"
  | "copy_lent"
  | "returned"
  | "ends_before_start"
  | "due_before_start"
  /** A day later than any time zone has reached. */
  | "day_in_future";

/** A change the server would certainly refuse; nothing was queued. */
export class LocalRefusal extends Error {
  readonly code: RefusalCode;

  constructor(code: RefusalCode) {
    super(`The change would be refused: ${code}`);
    this.name = "LocalRefusal";
    this.code = code;
  }
}

function check(valid: boolean) {
  if (!valid) throw new LocalRefusal("invalid");
}

const isDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
};

/** The server refuses a day that not even UTC+14 has reached. */
const inFuture = (day: string) => day > latestDay(Date.now());

function checkNotInFuture(day: string | null) {
  if (day !== null && inFuture(day)) throw new LocalRefusal("day_in_future");
}

const isPage = (value: number, min: number) =>
  Number.isInteger(value) && value >= min && value <= maxPages;

const isTime = (value: number) =>
  Number.isInteger(value) && value >= 0 && value <= maxDuration;

const isLength = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= maxDuration;

function requireBook(db: LocalDb, bookId: string) {
  const found = findBook(db, bookId);
  if (!found) throw new LocalRefusal("not_found");
  return found;
}

const seenOf = (current: Current): Seen =>
  current ? { id: current.id, status: current.status } : null;

const loanCopy = (db: LocalDb, loanId: string) =>
  db.select({ copyId: loan.copyId }).from(loan).where(eq(loan.id, loanId)).get()
    ?.copyId;

/** The columns of a change that has not been sent yet. */
const fresh = (actor: Actor) => ({
  userId: actor.userId,
  state: "waiting" as const,
  queuedAt: Date.now(),
  attempts: 0,
  failures: 0,
  sending: false,
});

/** The newest waiting change of the user that `matches`, by its `seq`. */
function lastWaiting(
  db: LocalDb,
  userId: string,
  matches: (change: Change) => boolean,
) {
  return (
    db
      .select()
      .from(queuedChange)
      .where(
        and(eq(queuedChange.state, "waiting"), eq(queuedChange.userId, userId)),
      )
      .orderBy(desc(queuedChange.seq))
      .all()
      .map(asChange)
      .find(matches)?.seq ?? null
  );
}

const changesReading: Record<ChangeKind, boolean> = {
  status: true,
  progress: false,
  finish: true,
  reopen: true,
  review: false,
  lend: false,
  return: false,
  pageCount: false,
  remove: false,
  goal: false,
  editLoan: false,
  removeProgress: false,
  markPut: false,
  markDelete: false,
  moveCopy: false,
  wantPlace: false,
};

/**
 * Whether a change sets a read-through's status: a progress entry does when
 * it finishes the book, removing one when that reads the book again.
 */
const setsStatus = (c: Change) =>
  changesReading[c.kind] ||
  (c.kind === "progress" && c.refs.finishes === true) ||
  (c.kind === "removeProgress" && c.refs.reopens === true);

/**
 * The waiting change a change of the book's reading builds on: the newest
 * status, finish, reopen or finishing entry of that book, which made the
 * read-through what the change expects.
 */
const readingParent = (db: LocalDb, userId: string, bookId: string) =>
  lastWaiting(
    db,
    userId,
    (c) => setsStatus(c) && "bookId" in c.refs && c.refs.bookId === bookId,
  );

/** Stores a prepared change and applies it to the copy; returns its `seq`. */
function insertChange(tx: LocalDb, actor: Actor, prepared: NewChange) {
  const row = tx
    .insert(queuedChange)
    .values({ ...prepared, ...fresh(actor) })
    .returning()
    .get();
  applyChange(tx, asChange(row));
  return row.seq;
}

/** Stores the change, applies it and tells subscribers, all or nothing. */
function enqueue<C extends NewChange>(
  db: LocalDb,
  actor: Actor,
  prepare: (tx: LocalDb) => C,
): C {
  const change = db.transaction((tx) => {
    const prepared = prepare(tx);
    insertChange(tx, actor, prepared);
    return prepared;
  });
  dataChanged();
  return change;
}

/**
 * Sets the user's reading status of a book on `date`, the reader's today;
 * returns the id of the read-through it creates or changes.
 */
export function setReadingStatus(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; status: ActiveStatus; date: string },
) {
  check(isDay(input.date));
  if (input.status !== "want") checkNotInFuture(input.date);
  return enqueue(db, actor, (tx) => {
    const found = requireBook(tx, input.bookId);
    const current = currentReading(tx, actor.userId, found.id);
    if (current?.status === "read" && input.status === "abandoned") {
      throw new LocalRefusal("finished");
    }
    const id = actor.newId();
    const creates = startsNewReadThrough(current, input.status);
    if (
      !creates &&
      current &&
      current.status !== input.status &&
      input.status === "abandoned" &&
      endsBeforeStart(current.startedOn, input.date)
    ) {
      throw new LocalRefusal("ends_before_start");
    }
    return {
      kind: "status",
      intent: {
        bookId: found.id,
        status: input.status,
        date: input.date,
        id,
        ifCurrent: seenOf(current),
      },
      tables: ["reading"],
      refs: {
        bookId: found.id,
        title: found.title,
        readingId: creates || !current ? id : current.id,
      },
      dependsOn: readingParent(tx, actor.userId, found.id),
    };
  }).refs.readingId;
}

const affectsProgress: Record<ChangeKind, boolean> = {
  status: true,
  progress: false,
  finish: true,
  reopen: true,
  review: false,
  lend: false,
  return: false,
  pageCount: true,
  remove: false,
  goal: false,
  editLoan: false,
  removeProgress: false,
  markPut: false,
  markDelete: false,
  moveCopy: false,
  wantPlace: false,
};

/**
 * The waiting change a progress entry builds on: the newest change of the
 * book's reading (`readingParent`) or of its page count, which a page beyond
 * the count before needs on the server first.
 */
const progressParent = (db: LocalDb, userId: string, bookId: string) =>
  lastWaiting(
    db,
    userId,
    (c) =>
      affectsProgress[c.kind] && "bookId" in c.refs && c.refs.bookId === bookId,
  );

export type ProgressInput = {
  bookId: string;
  date: string;
  pageCount?: number;
  duration?: number;
} & ({ page: number } | { time: number });

/**
 * Records the page or the time reached in the book the user is reading.
 * `pageCount` and `duration` are saved on a book that has none. The last
 * page finishes the book on `date`, as the server does (`finishesBook`).
 * Returns the entry's id.
 */
export function logProgress(db: LocalDb, actor: Actor, input: ProgressInput) {
  checkProgress(input);
  return enqueue(db, actor, (tx) => prepareProgress(tx, actor, input)).refs
    .progressId;
}

function checkProgress(input: ProgressInput) {
  const page = "page" in input ? input.page : undefined;
  const time = "time" in input ? input.time : undefined;
  check(
    isDay(input.date) &&
      (page === undefined || isPage(page, 0)) &&
      (time === undefined || isTime(time)) &&
      (input.pageCount === undefined || isPage(input.pageCount, 1)) &&
      (input.duration === undefined || isLength(input.duration)),
  );
  checkNotInFuture(input.date);
}

function prepareProgress(
  tx: LocalDb,
  actor: Actor,
  input: ProgressInput,
): Extract<NewChange, { kind: "progress" }> {
  const page = "page" in input ? input.page : undefined;
  const time = "time" in input ? input.time : undefined;
  const found = requireBook(tx, input.bookId);
  const current = currentReading(tx, actor.userId, found.id);
  if (current?.status !== "reading") throw new LocalRefusal("not_reading");
  const totals = totalsFor(found, input);
  if (time !== undefined && !totals.duration) {
    throw new LocalRefusal("invalid");
  }
  if (isBeyondEnd({ page, time }, totals)) {
    throw new LocalRefusal(
      page === undefined ? "beyond_end" : "beyond_last_page",
    );
  }
  const finishes = finishesBook(page, totals.pageCount);
  if (finishes && endsBeforeStart(current.startedOn, input.date)) {
    throw new LocalRefusal("ends_before_start");
  }
  const added = {
    ...(found.pageCount === null && input.pageCount
      ? { pageCount: input.pageCount }
      : {}),
    ...(found.duration === null && input.duration
      ? { duration: input.duration }
      : {}),
  };
  const id = actor.newId();
  return {
    kind: "progress",
    intent: {
      bookId: found.id,
      date: input.date,
      ...(page === undefined ? { time } : { page }),
      id,
      // Named, so the entry joins this read-through even when it was
      // finished or abandoned elsewhere before the entry arrives.
      readingId: current.id,
      ...added,
    },
    tables: tablesWith(
      finishes ? ["readingProgress", "reading"] : ["readingProgress"],
      added,
    ),
    refs: {
      bookId: found.id,
      title: found.title,
      readingId: current.id,
      progressId: id,
      ...(finishes ? { finishes: true as const, ...keptOf(current) } : {}),
    },
    dependsOn: progressParent(tx, actor.userId, found.id),
  };
}

/** What a finish has to give back when it is taken back before it is sent. */
const keptOf = (current: Current): Kept => ({
  ...(current?.format && { keptFormat: current.format }),
  ...(current &&
    (current.rating !== null || current.note !== null) && {
      keptReview: { rating: current.rating, note: current.note },
    }),
});

const givenBack = ({ keptFormat, keptReview }: Kept) => ({
  format: keptFormat ?? null,
  ...(keptReview ?? noReview),
});

/** The tables a change writes to, with `book` when it saves a total on it. */
const tablesWith = (
  tables: (typeof queuedChange.$inferSelect)["tables"],
  added: { pageCount?: number; duration?: number },
): (typeof queuedChange.$inferSelect)["tables"] =>
  Object.keys(added).length > 0 ? [...tables, "book"] : tables;

/**
 * Logs a page reached by turning pages in the reader: raises the day's entry
 * of the current read-through, or adds it. `pageCount` (a PDF's) stands in
 * for a book without one and is saved with its first entry. Returns the
 * entry's id, or null when nothing was logged. Tells no subscribers: it runs on every page turn.
 */
export function logPageReached(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; date: string; page: number; pageCount?: number },
) {
  const { bookId, date, page } = input;
  if (
    !isDay(date) ||
    inFuture(date) ||
    !isPage(page, 1) ||
    (input.pageCount !== undefined && !isPage(input.pageCount, 1))
  ) {
    return null;
  }
  return db.transaction((tx) => {
    const found = findBook(tx, bookId);
    const pageCount = found?.pageCount ?? input.pageCount;
    if (!found || !pageCount || page > pageCount) return null;
    const added = found.pageCount === null ? input.pageCount : undefined;
    const current = currentReading(tx, actor.userId, bookId);
    if (current?.status !== "reading") return null;
    const entries = progressOf(tx, current.id);
    const totals = { pageCount, duration: found.duration };
    if (!raisesProgress(entries, { date, page, time: null }, totals)) {
      return null;
    }
    const existing = dayEntry(entries, date);
    return queueAutomaticEntry(tx, actor, {
      found,
      current,
      id: existing?.id ?? actor.newId(),
      creates: !existing,
      date,
      reached: { page },
      added: added ? { pageCount: added } : {},
    });
  });
}

/**
 * Logs the time reached by listening in the player, as `logPageReached` does
 * for pages: raises the day's entry of the current read-through, or adds it.
 * A time beyond the book's length counts as its end. Returns the entry's id,
 * or null when nothing was logged. Tells no subscribers.
 */
export function logTimeReached(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; date: string; time: number },
) {
  const { bookId, date } = input;
  if (!isDay(date) || inFuture(date) || !isTime(input.time) || input.time < 1) {
    return null;
  }
  return db.transaction((tx) => {
    const found = findBook(tx, bookId);
    if (!found?.duration) return null;
    const time = Math.min(input.time, found.duration);
    const current = currentReading(tx, actor.userId, bookId);
    if (current?.status !== "reading") return null;
    const entries = progressOf(tx, current.id);
    const totals = { pageCount: found.pageCount, duration: found.duration };
    if (!raisesProgress(entries, { date, page: null, time }, totals)) {
      return null;
    }
    const existing = dayEntry(entries, date, "time");
    return queueAutomaticEntry(tx, actor, {
      found,
      current,
      id: existing?.id ?? actor.newId(),
      creates: !existing,
      date,
      reached: { time },
      added: {},
    });
  });
}

/**
 * Queues an automatic entry, or rewrites the waiting change of the same entry
 * unless a run is sending it (`sending`); applies it to the local copy and
 * returns its id. A raise made while the change is being sent is queued as a
 * second change, which the run folds into the first when that one comes back
 * unsent (`releaseChange`).
 */
function queueAutomaticEntry(
  tx: LocalDb,
  actor: Actor,
  entry: {
    found: { title: string };
    current: { id: string; bookId: string };
    id: string;
    /** The entry is not in the copy yet. */
    creates: boolean;
    date: string;
    reached: { page: number } | { time: number };
    added: { pageCount?: number };
  },
) {
  const { found, current, id, creates, date, reached, added } = entry;
  const bookId = current.bookId;
  const waitingEntry = waitingAutomatic(tx, id).find((c) => !c.sending);
  if (waitingEntry) {
    const row = tx
      .update(queuedChange)
      .set({ intent: { ...waitingEntry.intent, ...reached } })
      .where(eq(queuedChange.seq, waitingEntry.seq))
      .returning()
      .get();
    applyChange(tx, asChange(row));
    return id;
  }
  insertChange(tx, actor, {
    kind: "progress",
    intent: {
      bookId,
      date,
      ...reached,
      id,
      ...added,
      readingId: current.id,
      automatic: true,
    },
    tables: tablesWith(["readingProgress"], added),
    refs: {
      bookId,
      title: found.title,
      readingId: current.id,
      progressId: id,
      automatic: true,
      ...(creates ? { creates: true as const } : {}),
    },
    dependsOn: progressParent(tx, actor.userId, bookId),
  });
  return id;
}

/** What removing an entry did. */
export type EntryRemoved =
  /** The entry was only on this phone: the changes that made it are gone. */
  | "dropped"
  /** A removal is queued and shown. */
  | "queued";

/** The waiting changes that make or raise an entry, oldest first. */
const waitingEntryChanges = (db: LocalDb, userId: string, progressId: string) =>
  waiting(db).filter(
    (change): change is Of<"progress"> =>
      change.kind === "progress" &&
      change.userId === userId &&
      change.refs.progressId === progressId,
  );

/** Whether the entry is the final entry of a finish still waiting, whose id the server never sees. */
const madeByWaitingFinish = (db: LocalDb, userId: string, progressId: string) =>
  lastWaiting(
    db,
    userId,
    (c) => c.kind === "finish" && c.refs.progressId === progressId,
  ) !== null;

/**
 * Whether the entry is the final entry of a finish the server accepted while
 * the pull after it failed: the server made its own id for the entry, which
 * only a pull brings. The sign is the missing hash, as for people
 * (`isUnconfirmedContact`). It also holds for a last page logged by hand, but
 * not while that still waits, since the server gets its id.
 */
function isUnconfirmedFinalEntry(
  db: LocalDb,
  userId: string,
  progressId: string,
) {
  const pulled = db
    .select({ name: syncHash.tableName })
    .from(syncHash)
    .where(eq(syncHash.tableName, "readingProgress"))
    .get();
  if (pulled || waitingEntryChanges(db, userId, progressId).length > 0) {
    return false;
  }
  const entry = db
    .select()
    .from(readingProgress)
    .where(eq(readingProgress.id, progressId))
    .get();
  const owner = entry && readingOwner(db, entry.readingId);
  const found = owner && findBook(db, owner.bookId);
  return !!found && reopensWithout(db, userId, found, entry);
}

/**
 * Whether the change saves a page count or a length on the book that progress
 * or a finish waiting after it may need.
 */
const savesNeededTotal = (db: LocalDb, made: Of<"progress">) =>
  (made.intent.pageCount !== undefined || made.intent.duration !== undefined) &&
  waiting(db).some(
    (c) =>
      (c.kind === "progress" || c.kind === "finish") &&
      c.seq > made.seq &&
      c.refs.bookId === made.refs.bookId &&
      c.refs.progressId !== made.refs.progressId,
  );

/**
 * Whether forgetting the changes that make an entry takes it back without a
 * trace on the server: one of them adds it (by hand, or the reader's first
 * entry of the day), none was sent or tried, and nothing else builds on them
 * or on a total they save.
 */
function isOnlyHere(db: LocalDb, made: Of<"progress">[]) {
  const seqs = new Set(made.map((c) => c.seq));
  return (
    made.some((c) => c.refs.automatic !== true || c.refs.creates === true) &&
    made.every((c) => !c.sending && c.attempts === 0) &&
    made.every((c) => dependants(db, c.seq).every((d) => seqs.has(d.seq))) &&
    !made.some((c) => savesNeededTotal(db, c))
  );
}

/**
 * Removes one of the user's progress entries of a book, as the server's
 * `deleteProgress`: the page and time follow the entries left, and the final
 * entry of the finished read-through reads it again. An entry only on this
 * phone goes with the waiting changes that made it, and nothing is sent;
 * otherwise a removal is queued. The final entry of a finish cannot be removed
 * until a pull has brought it (`isRemovableEntry`): undo the finish instead.
 */
export function removeProgress(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; progressId: string },
): EntryRemoved {
  const done = db.transaction((tx): EntryRemoved => {
    const found = requireBook(tx, input.bookId);
    const entry = ownEntry(tx, actor.userId, found.id, input.progressId);
    if (!entry || !isRemovableEntry(tx, actor.userId, entry.id)) {
      throw new LocalRefusal("not_found");
    }
    const made = waitingEntryChanges(tx, actor.userId, entry.id);
    if (isOnlyHere(tx, made)) {
      tx.delete(queuedChange)
        .where(
          inArray(
            queuedChange.seq,
            made.map((c) => c.seq),
          ),
        )
        .run();
      const finishing = made.find((c) => c.refs.finishes);
      const takesFinishBack =
        finishing && reopensWithout(tx, actor.userId, found, entry);
      deleteEntry(tx, actor.userId, found, entry);
      if (takesFinishBack) {
        tx.update(reading)
          .set(givenBack(finishing.refs))
          .where(eq(reading.id, entry.readingId))
          .run();
      }
      // A total the entry saved on the book goes with it.
      for (const { intent } of made) {
        if (intent.pageCount !== undefined) {
          tx.update(book)
            .set({ pageCount: null })
            .where(
              and(eq(book.id, found.id), eq(book.pageCount, intent.pageCount)),
            )
            .run();
        }
        if (intent.duration !== undefined) {
          tx.update(book)
            .set({ duration: null })
            .where(
              and(eq(book.id, found.id), eq(book.duration, intent.duration)),
            )
            .run();
        }
      }
      reapplyKeepingOrder(tx);
      return "dropped";
    }
    const reopens = reopensWithout(tx, actor.userId, found, entry);
    insertChange(tx, actor, {
      kind: "removeProgress",
      intent: { bookId: found.id, id: entry.id },
      tables: ["readingProgress", "reading"],
      refs: {
        bookId: found.id,
        title: found.title,
        readingId: entry.readingId,
        progressId: entry.id,
        date: entry.date,
        page: entry.page,
        time: entry.time,
        ...(reopens ? { reopens: true as const } : {}),
      },
      // Not on the changes that made or raised the entry: when they are
      // refused, the server may still have it, and answers 404 if not.
      dependsOn: null,
    });
    return "queued";
  });
  dataChanged();
  return done;
}

/**
 * Whether the entry can be removed on this phone: everything but the final
 * entry of a finish still waiting or not pulled since, whose id only this
 * phone knows.
 */
export const isRemovableEntry = (
  db: LocalDb,
  userId: string,
  progressId: string,
) =>
  !madeByWaitingFinish(db, userId, progressId) &&
  !isUnconfirmedFinalEntry(db, userId, progressId);

/**
 * Marks the book as read on `date`, null when the user does not remember;
 * on a book already read this changes the date. `pageCount` is saved on a
 * book that has none. Returns the read-through's id.
 */
export function finishBook(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; date: string | null; pageCount?: number },
) {
  check(
    (input.date === null || isDay(input.date)) &&
      (input.pageCount === undefined || isPage(input.pageCount, 1)),
  );
  checkNotInFuture(input.date);
  return enqueue(db, actor, (tx) => {
    const found = requireBook(tx, input.bookId);
    const current = currentReading(tx, actor.userId, found.id);
    if (current && endsBeforeStart(current.startedOn, input.date)) {
      throw new LocalRefusal("ends_before_start");
    }
    const added = found.pageCount === null ? input.pageCount : undefined;
    const id = actor.newId();
    return {
      kind: "finish",
      intent: {
        bookId: found.id,
        date: input.date,
        id,
        ifCurrent: seenOf(current),
        ...(added ? { pageCount: added } : {}),
      },
      tables: added
        ? ["reading", "readingProgress", "book"]
        : ["reading", "readingProgress"],
      refs: {
        bookId: found.id,
        title: found.title,
        readingId: current?.id ?? id,
        progressId: actor.newId(),
        ...keptOf(current),
      },
      dependsOn: readingParent(tx, actor.userId, found.id),
    };
  }).refs.readingId;
}

/**
 * Finishes a book once more that was just put back to being read. The time it
 * was finished at is logged first: its final entry went with the reopening, and
 * without it the phone and the server would end a book that has both on its
 * last page.
 */
export function finishAgain(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; endedOn: string | null; time: number | null },
) {
  const { bookId, endedOn, time } = input;
  db.transaction((tx) => {
    const { duration } = requireBook(tx, bookId);
    const latest = getMyReading(tx, actor.userId, bookId)?.current?.time;
    if (
      endedOn !== null &&
      time !== null &&
      time !== latest &&
      duration !== null &&
      time <= duration
    ) {
      logProgress(tx, actor, { bookId, date: endedOn, time });
    }
    finishBook(tx, actor, { bookId, date: endedOn });
  });
}

/** Gives the finished read-through `status` again. */
const reopening = (
  db: LocalDb,
  actor: Actor,
  found: { id: string; title: string },
  readingId: string,
  status: Reopened,
) =>
  ({
    kind: "reopen",
    intent: {
      bookId: found.id,
      status,
      ifCurrent: { id: readingId, status: "read" },
    },
    tables: ["reading", "readingProgress"],
    refs: { bookId: found.id, title: found.title, readingId },
    dependsOn: readingParent(db, actor.userId, found.id),
  }) satisfies NewChange;

/**
 * Puts a finished book that is not finished yet back to being read, as the
 * server's `reopen`: its finish date goes, its rating and note show again
 * once it is finished.
 */
export function reopenBook(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string },
) {
  reopenAs(db, actor, input.bookId, "reading");
}

function reopenAs(db: LocalDb, actor: Actor, bookId: string, status: Reopened) {
  enqueue(db, actor, (tx) => {
    const found = requireBook(tx, bookId);
    const current = currentReading(tx, actor.userId, found.id);
    if (current?.status !== "read") throw new LocalRefusal("not_finished");
    return reopening(tx, actor, found, current.id, status);
  });
}

/**
 * Turns the current read-through into `status`, as if it had never had the
 * one it has: `setReadingStatus` alone could start a new one beside it. For
 * whoever clears a status and then picks another.
 */
export function correctReadingStatus(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; status: ActiveStatus; date: string },
) {
  const { bookId, status, date } = input;
  db.transaction((tx) => {
    const current = currentReading(tx, actor.userId, bookId);
    const isUndated = current?.startedOn === null;
    const reopen = (as: Reopened) => reopenAs(tx, actor, bookId, as);
    const set = (as: ActiveStatus) =>
      setReadingStatus(tx, actor, { bookId, status: as, date });

    if (current?.status === "read") {
      reopen(status === "want" ? "want" : "reading");
      if (status === "abandoned") set("abandoned");
      if (status === "reading" && isUndated) {
        // Only what starts reading again gives it a start date.
        set("abandoned");
        set("reading");
      }
    } else if (current?.status === "abandoned" && status === "want") {
      if (isUndated) {
        // Being read in between would give it a start date.
        finishBook(tx, actor, { bookId, date: null });
        reopen("want");
      } else {
        set("reading");
        set("want");
      }
    } else {
      set(status);
    }
  });
}

/** What undoing a finish did, or that it needs the server. */
export type FinishUndone =
  /** The finish was still waiting: it is gone, and the copy is as before. */
  | "discarded"
  /** A reopen is queued and shown. */
  | "queued"
  /**
   * Nothing changed: the finish made the read-through and was sent or tried,
   * and only the server can clear it (`DELETE` of the status).
   */
  | "needs-server";

/** Only another day for a finished book, or none. */
const isDayChange = (change: Of<"finish">) =>
  change.intent.ifCurrent?.status === "read";

/** The waiting finish that made `readingId` read, the newest when several. */
function waitingFinish(
  db: LocalDb,
  userId: string,
  bookId: string,
  readingId: string,
) {
  const seq = lastWaiting(
    db,
    userId,
    (c) =>
      c.kind === "finish" &&
      c.refs.bookId === bookId &&
      c.refs.readingId === readingId &&
      !isDayChange(c),
  );
  return seq === null ? undefined : (rowOf(db, seq) as Of<"finish">);
}

const dependants = (db: LocalDb, seq: number) =>
  db
    .select()
    .from(queuedChange)
    .where(
      and(eq(queuedChange.state, "waiting"), eq(queuedChange.dependsOn, seq)),
    )
    .all()
    .map(asChange);

/**
 * The waiting changes built on a finish that go with it when it is taken
 * back: reviews and other days of its read-through that no run is sending,
 * and what builds on those. Null when anything else builds on one of them.
 */
function takenBackWith(db: LocalDb, change: Of<"finish">): Change[] | null {
  const taken: Change[] = [];
  for (const built of dependants(db, change.seq)) {
    const goes =
      !built.sending &&
      (built.kind === "review" ||
        (built.kind === "finish" && isDayChange(built))) &&
      built.refs.readingId === change.refs.readingId;
    const further = goes
      ? takenBackWith(db, { ...change, seq: built.seq })
      : null;
    if (!further) return null;
    taken.push(built, ...further);
  }
  return taken;
}

/**
 * Whether forgetting the waiting finish can give the copy back as it was:
 * no run is sending it, it has never been tried (so it cannot have reached
 * the server with a lost answer), nothing but reviews and other days of its
 * read-through builds on it (they go with it), and the read-through had no end before, so
 * finishing lost nothing.
 */
const isTakeBack = (db: LocalDb, change: Of<"finish">) =>
  !change.sending &&
  change.attempts === 0 &&
  takenBackWith(db, change) !== null &&
  (change.intent.ifCurrent === null ||
    change.intent.ifCurrent.status === "want" ||
    change.intent.ifCurrent.status === "reading");

/**
 * Takes the local effect of a finish back that `isTakeBack` allows: the
 * read-through it made goes with its entries, or the one it changed gets its
 * status back without its end and its final entry. A page count it saved on
 * the book goes too.
 */
function revertFinish(
  db: LocalDb,
  { intent, refs }: Of<"finish">,
  taken: Change[],
) {
  if (intent.ifCurrent === null) {
    db.delete(readingProgress)
      .where(eq(readingProgress.readingId, intent.id))
      .run();
    db.delete(reading).where(eq(reading.id, intent.id)).run();
  } else {
    db.update(reading)
      .set({
        status: intent.ifCurrent.status,
        endedOn: null,
        ...givenBack(refs),
      })
      .where(eq(reading.id, refs.readingId))
      .run();
    const finals = taken.flatMap((c) =>
      c.kind === "finish" ? [c.refs.progressId] : [],
    );
    db.delete(readingProgress)
      .where(inArray(readingProgress.id, [refs.progressId, ...finals]))
      .run();
  }
  if (intent.pageCount !== undefined) {
    db.update(book)
      .set({ pageCount: null })
      .where(
        and(eq(book.id, refs.bookId), eq(book.pageCount, intent.pageCount)),
      )
      .run();
  }
}

/**
 * Undoes marking a book as read, as `undoFinish` in core planned it from the
 * status before. While the finish still waits untried and nothing but reviews
 * and other days of the read-through builds on it, it is forgotten with them: nothing is
 * sent and the copy is as before. Otherwise a
 * `reopen` is queued, building on the finish when that still waits. A
 * read-through the finish made can then only be cleared by the server, which
 * the answer `needs-server` leaves to the caller.
 */
export function undoFinishBook(
  db: LocalDb,
  actor: Actor,
  input: {
    bookId: string;
    /** The read-through the finish marked as read. */
    readingId: string;
    undo: NonNullable<UndoFinish>;
  },
): FinishUndone {
  const done = db.transaction((tx): FinishUndone => {
    const found = requireBook(tx, input.bookId);
    const current = currentReading(tx, actor.userId, found.id);
    if (current?.id !== input.readingId || current.status !== "read") {
      throw new LocalRefusal("not_finished");
    }
    const finish = waitingFinish(tx, actor.userId, found.id, current.id);
    if (finish && isTakeBack(tx, finish)) {
      const taken = takenBackWith(tx, finish) ?? [];
      const seqs = [finish, ...taken].map((c) => c.seq);
      tx.delete(queuedChange).where(inArray(queuedChange.seq, seqs)).run();
      revertFinish(tx, finish, taken);
      reapplyKeepingOrder(tx);
      return "discarded";
    }
    if (input.undo.kind === "clear") return "needs-server";
    insertChange(
      tx,
      actor,
      reopening(tx, actor, found, current.id, input.undo.status),
    );
    return "queued";
  });
  if (done !== "needs-server") dataChanged();
  return done;
}

/**
 * Takes a read-through out of the copy that the server has just cleared, so
 * that the next status does not build on it, as long as it is the one that was
 * `seen`. The next pull brings both tables as the server has them.
 */
export function forgetReading(
  db: LocalDb,
  userId: string,
  bookId: string,
  seen: NonNullable<Seen>,
) {
  db.transaction((tx) => {
    if (!isSeen(currentReading(tx, userId, bookId), seen)) return;
    tx.delete(readingProgress)
      .where(eq(readingProgress.readingId, seen.id))
      .run();
    tx.delete(reading).where(eq(reading.id, seen.id)).run();
    tx.delete(syncHash)
      .where(inArray(syncHash.tableName, ["reading", "readingProgress"]))
      .run();
  });
  dataChanged();
}

/**
 * Sets, changes or clears (null) the rating, the note and the format of one of
 * the user's finished or abandoned read-throughs, as the server's `setReview`. A
 * field left out stays as it is, so a change never carries an outdated copy
 * of the other one. The note is trimmed, and a blank one is none.
 */
export function setReview(
  db: LocalDb,
  actor: Actor,
  input: {
    bookId: string;
    readingId: string;
    rating?: number | null;
    note?: string | null;
    format?: ReadFormat | null;
  },
) {
  const note =
    input.note === undefined ? undefined : input.note?.trim() || null;
  check(
    (input.rating == null ||
      (Number.isInteger(input.rating) &&
        input.rating >= 1 &&
        input.rating <= 5)) &&
      (note == null || note.length <= maxReviewNote) &&
      (input.format == null || readFormats.includes(input.format)),
  );
  db.transaction((tx) => {
    const found = requireBook(tx, input.bookId);
    const target = readingOwner(tx, input.readingId);
    if (target?.userId !== actor.userId || target.bookId !== found.id) {
      throw new LocalRefusal("not_found");
    }
    if (!isReviewable(tx, input.readingId)) {
      throw new LocalRefusal("not_finished");
    }
    const intent = {
      bookId: found.id,
      readingId: input.readingId,
      ...(input.rating !== undefined && { rating: input.rating }),
      ...(note !== undefined && { note }),
      ...(input.format !== undefined && { format: input.format }),
    };
    // Choices made one after the other are one change, unless anything else
    // was done with the book in between.
    const last = lastWaiting(
      tx,
      actor.userId,
      (c) => "bookId" in c.refs && c.refs.bookId === found.id,
    );
    const before = last === null ? undefined : rowOf(tx, last);
    if (
      before?.kind === "review" &&
      before.intent.readingId === input.readingId &&
      !before.sending &&
      before.attempts === 0
    ) {
      const row = tx
        .update(queuedChange)
        .set({ intent: { ...before.intent, ...intent } })
        .where(eq(queuedChange.seq, before.seq))
        .returning()
        .get();
      applyChange(tx, asChange(row));
      return;
    }
    insertChange(tx, actor, {
      kind: "review",
      intent,
      tables: ["reading"],
      refs: {
        bookId: found.id,
        title: found.title,
        readingId: input.readingId,
      },
      dependsOn: lastWaiting(
        tx,
        actor.userId,
        (c) =>
          setsStatus(c) &&
          "readingId" in c.refs &&
          c.refs.readingId === input.readingId,
      ),
    });
  });
  dataChanged();
}

/**
 * Whether the server may not know the person's id: a queued lend made them up,
 * or no pull has brought the `contact` table since a change touched it. The
 * second sign is the cheap reliable one for a lend the server accepted while
 * the pull after it failed: the accepted change is gone from the queue, but
 * settling it took the table's hash away (`takeOut`), and only a pull that
 * brings the server's rows puts it back. It also holds for people the server
 * does know, who are then found by name, as the server finds them: no two
 * people share a folded name there.
 */
export function isUnconfirmedContact(db: LocalDb, contactId: string) {
  const pulled = db
    .select({ name: syncHash.tableName })
    .from(syncHash)
    .where(eq(syncHash.tableName, "contact"))
    .get();
  return (
    !pulled ||
    db
      .select({ refs: queuedChange.refs })
      .from(queuedChange)
      .where(inArray(queuedChange.kind, ["lend", "editLoan"]))
      .all()
      .some(
        ({ refs }) =>
          (refs as Refs["lend"] | Refs["editLoan"]).contactId === contactId,
      )
  );
}

/**
 * A person as the server can find them later: by name while the server may
 * not know their id (`isUnconfirmedContact`), since a made-up id is never seen
 * there and the next pull replaces it with the server's own.
 */
export function lastingContact(
  db: LocalDb,
  person: ContactInput,
): ContactInput {
  if (!("id" in person) || !isUnconfirmedContact(db, person.id)) return person;
  const known = db
    .select({ name: contact.name })
    .from(contact)
    .where(eq(contact.id, person.id))
    .get();
  return known ? { name: known.name } : person;
}

/**
 * Lends one of the household's copies to a known person or a new name;
 * returns the loan's id.
 */
export function lendCopy(
  db: LocalDb,
  actor: Actor,
  input: {
    copyId: string;
    contact: ContactInput;
    startedOn: string;
    dueOn?: string | null;
    note?: string;
  },
) {
  const note = input.note?.trim() || null;
  const dueOn = input.dueOn ?? null;
  const name = "name" in input.contact ? input.contact.name.trim() : null;
  check(
    isDay(input.startedOn) &&
      (dueOn === null || isDay(dueOn)) &&
      (note?.length ?? 0) <= maxLoanNote &&
      (name === null || (name.length > 0 && name.length <= maxContactName)),
  );
  if (dueOn !== null && dueOn < input.startedOn) {
    throw new LocalRefusal("due_before_start");
  }
  return enqueue(db, actor, (tx) => {
    const found = tx
      .select({ bookId: book.id, title: book.title })
      .from(copy)
      .innerJoin(book, eq(book.id, copy.bookId))
      .where(eq(copy.id, input.copyId))
      .get();
    if (!found) throw new LocalRefusal("not_found");
    if (activeLoan(tx, input.copyId)) throw new LocalRefusal("copy_lent");
    let person: ContactInput;
    let contactName: string;
    if ("id" in input.contact) {
      const known = tx
        .select()
        .from(contact)
        .where(eq(contact.id, input.contact.id))
        .get();
      if (!known) throw new LocalRefusal("not_found");
      // The server may never have seen that id; it finds the person by name.
      person = isUnconfirmedContact(tx, known.id)
        ? { name: known.name }
        : { id: known.id };
      contactName = known.name;
    } else {
      contactName = name ?? "";
      person = { name: contactName };
    }
    const id = actor.newId();
    const copyId = input.copyId;
    return {
      kind: "lend",
      intent: {
        copyId: input.copyId,
        contact: person,
        startedOn: input.startedOn,
        dueOn,
        note,
        id,
      },
      tables: "name" in person ? ["loan", "contact"] : ["loan"],
      refs: {
        bookId: found.bookId,
        title: found.title,
        loanId: id,
        contactName,
        ...("name" in person ? { contactId: actor.newId() } : {}),
      },
      // A return still waiting is what freed the copy.
      dependsOn: lastWaiting(
        tx,
        actor.userId,
        (c) => c.kind === "return" && loanCopy(tx, c.refs.loanId) === copyId,
      ),
    };
  }).refs.loanId;
}

/** Whether a change made the loan or changes it. */
const isOfLoan = (c: Change, loanId: string) =>
  (c.kind === "lend" || c.kind === "return" || c.kind === "editLoan") &&
  c.refs.loanId === loanId;

const isLendWaiting = (db: LocalDb, loanId: string) =>
  waiting(db).some((c) => c.kind === "lend" && c.refs.loanId === loanId);

/**
 * Takes a loan back out of the queue as long as the server cannot have heard of
 * it, with what was changed about it since and the person it made up. False
 * once it was sent, or tried: a lost answer leaves the loan on the server.
 */
export function forgetLend(db: LocalDb, loanId: string): boolean {
  const forgotten = db.transaction((tx) => {
    const changes = waiting(tx).filter((c) => isOfLoan(c, loanId));
    const lend = changes.find((c) => c.kind === "lend");
    if (!lend || lend.attempts > 0 || changes.some((c) => c.sending)) {
      return false;
    }
    for (const change of changes) takeOut(tx, change);
    tx.delete(loan).where(eq(loan.id, loanId)).run();
    const { contactId } = lend.refs;
    const isNamed =
      contactId !== undefined &&
      tx
        .select({ id: loan.id })
        .from(loan)
        .where(eq(loan.contactId, contactId))
        .get() !== undefined;
    if (contactId !== undefined && !isNamed) {
      tx.delete(contact).where(eq(contact.id, contactId)).run();
    }
    return true;
  });
  if (forgotten) dataChanged();
  return forgotten;
}

export type LendUndone = "undone" | "returned" | "needs-server";

/**
 * Undoes the loan `loanId`, and no other: nothing happens once it has ended. A
 * loan that is on its way is sent first, again if its answer was lost, so that
 * the deletion cannot overtake it and leave it on the server.
 */
export async function undoLend(
  db: LocalDb,
  loanId: string,
  server: {
    sync(): Promise<unknown>;
    remove(loanId: string): Promise<unknown>;
  },
): Promise<LendUndone> {
  const hasEnded = () =>
    !!db
      .select({ endedOn: loan.endedOn })
      .from(loan)
      .where(eq(loan.id, loanId))
      .get()?.endedOn;
  if (hasEnded()) return "returned";
  if (forgetLend(db, loanId)) return "undone";
  await server.sync();
  if (hasEnded()) return "returned";
  if (isLendWaiting(db, loanId)) {
    return "needs-server";
  }
  await server.remove(loanId);
  return "undone";
}

/**
 * Deletes the entry of the loan `loanId`, ended or not. A lend the server
 * cannot have heard of is only taken out of the queue; one that may be on its
 * way is sent first, as for `undoLend`. False if it still waits after that.
 */
export async function deleteLoan(
  db: LocalDb,
  loanId: string,
  server: Parameters<typeof undoLend>[2],
): Promise<boolean> {
  if (forgetLend(db, loanId)) return true;
  if (isLendWaiting(db, loanId)) {
    await server.sync();
    if (isLendWaiting(db, loanId)) return false;
  }
  await server.remove(loanId);
  return true;
}

/** Marks a lent or borrowed loan returned on `endedOn`. */
export function returnLoan(
  db: LocalDb,
  actor: Actor,
  input: { loanId: string; endedOn: string },
) {
  check(isDay(input.endedOn));
  enqueue(db, actor, (tx) => {
    const found = tx
      .select({
        startedOn: loan.startedOn,
        endedOn: loan.endedOn,
        bookId: book.id,
        title: book.title,
        contactName: contact.name,
      })
      .from(loan)
      .innerJoin(book, eq(book.id, loan.bookId))
      .innerJoin(contact, eq(contact.id, loan.contactId))
      .where(eq(loan.id, input.loanId))
      .get();
    if (!found) throw new LocalRefusal("not_found");
    if (found.endedOn !== null) throw new LocalRefusal("returned");
    if (input.endedOn < found.startedOn) {
      throw new LocalRefusal("ends_before_start");
    }
    return {
      kind: "return",
      intent: { loanId: input.loanId, endedOn: input.endedOn },
      tables: ["loan"],
      refs: {
        bookId: found.bookId,
        title: found.title,
        loanId: input.loanId,
        contactName: found.contactName,
      },
      dependsOn: lastWaiting(
        tx,
        actor.userId,
        (c) => c.kind === "lend" && c.refs.loanId === input.loanId,
      ),
    };
  });
}

/**
 * Corrects the person, dates, due day and note of a loan, active or returned,
 * as the web's "Edit loan"; an `endedOn` of null reopens a returned loan. Only
 * what is given changes, the rest stays as others have changed it meanwhile.
 */
export function editLoan(
  db: LocalDb,
  actor: Actor,
  input: {
    loanId: string;
    contact?: ContactInput;
    startedOn?: string;
    endedOn?: string | null;
    dueOn?: string | null;
    note?: string | null;
  },
) {
  const { loanId, contact: chosen, ...changes } = input;
  const name = chosen && "name" in chosen ? chosen.name.trim() : null;
  check(
    [changes.startedOn, changes.endedOn, changes.dueOn].every(
      (day) => day == null || isDay(day),
    ) &&
      (changes.note?.length ?? 0) <= maxLoanNote &&
      (name === null || (name.length > 0 && name.length <= maxContactName)),
  );
  enqueue(db, actor, (tx) => {
    const found = tx
      .select({
        contactId: loan.contactId,
        startedOn: loan.startedOn,
        endedOn: loan.endedOn,
        dueOn: loan.dueOn,
        copyId: loan.copyId,
        bookId: book.id,
        title: book.title,
      })
      .from(loan)
      .innerJoin(book, eq(book.id, loan.bookId))
      .where(eq(loan.id, loanId))
      .get();
    if (!found) throw new LocalRefusal("not_found");
    const { startedOn, endedOn, dueOn } = { ...found, ...changes };
    const reopens = found.endedOn !== null && endedOn === null;
    if (reopens && found.copyId && activeLoan(tx, found.copyId)) {
      throw new LocalRefusal("copy_lent");
    }
    if (endedOn !== null && endedOn < startedOn) {
      throw new LocalRefusal("ends_before_start");
    }
    if (dueOn !== null && dueOn < startedOn) {
      throw new LocalRefusal("due_before_start");
    }
    const who = chosen ?? { id: found.contactId };
    let person: ContactInput | undefined;
    let contactName: string;
    if ("id" in who) {
      const known = tx
        .select()
        .from(contact)
        .where(eq(contact.id, who.id))
        .get();
      if (!known) throw new LocalRefusal("not_found");
      if (known.id !== found.contactId) {
        // The server may never have seen that id; it finds the person by name.
        person = isUnconfirmedContact(tx, known.id)
          ? { name: known.name }
          : { id: known.id };
      }
      contactName = known.name;
    } else {
      contactName = name ?? "";
      person = { name: contactName };
    }
    return {
      kind: "editLoan",
      intent: { loanId, ...(person && { contact: person }), ...changes },
      tables: person && "name" in person ? ["loan", "contact"] : ["loan"],
      refs: {
        bookId: found.bookId,
        title: found.title,
        loanId,
        contactName,
        ...(person && "name" in person ? { contactId: actor.newId() } : {}),
      },
      // The lend that made the loan, or the change of it this one follows.
      dependsOn: lastWaiting(tx, actor.userId, (c) => isOfLoan(c, loanId)),
    };
  });
}

/**
 * The loan's waiting return, if forgetting it is enough to take it back: no run
 * is sending it, it has never been tried (so it cannot have reached the server
 * with a lost answer), and nothing was made after it that builds on it.
 */
function forgettableReturn(db: LocalDb, userId: string, loanId: string) {
  const seq = lastWaiting(db, userId, (c) => isOfLoan(c, loanId));
  const change = seq === null ? undefined : rowOf(db, seq);
  return change?.kind === "return" &&
    !change.sending &&
    change.attempts === 0 &&
    dependants(db, change.seq).length === 0
    ? change
    : undefined;
}

/**
 * Takes a loan marked returned back to lent out or borrowed. A return that was
 * never sent is forgotten; otherwise this is the web's "Edit loan" clearing the
 * return day. Refused when the loan has another end than `endedOn`, the day of
 * one's own return: then somebody else returned it.
 */
export function reopenLoan(
  db: LocalDb,
  actor: Actor,
  { loanId, endedOn }: { loanId: string; endedOn?: string },
) {
  const isForgotten = db.transaction((tx) => {
    const change = forgettableReturn(tx, actor.userId, loanId);
    if (!change) return false;
    takeOut(tx, change);
    // Another end came from the server: somebody else returned it too.
    tx.update(loan)
      .set({ endedOn: null })
      .where(and(eq(loan.id, loanId), eq(loan.endedOn, change.intent.endedOn)))
      .run();
    return true;
  });
  if (isForgotten) dataChanged();
  const now = db
    .select({ endedOn: loan.endedOn })
    .from(loan)
    .where(eq(loan.id, loanId))
    .get()?.endedOn;
  if (endedOn && now && now !== endedOn) throw new LocalRefusal("returned");
  if (!isForgotten) editLoan(db, actor, { loanId, endedOn: null });
}

/** The tables removing books writes to. */
const removedTables: (typeof queuedChange.$inferSelect)["tables"] = [
  "book",
  "bookIdentifier",
  "copy",
  "bookFile",
  "audioTrack",
  "audioChapter",
];

/**
 * Removes copies and files of the books, as the server's `removeBooks`: those
 * the person was asked about (`only`), or every one without it. A book left
 * with none that nobody has read or borrowed is deleted, the others stay in
 * the reading histories. Refused whole when a copy to remove is lent out.
 */
export function removeBooks(
  db: LocalDb,
  actor: Actor,
  input: Intents["remove"],
) {
  const { only } = input;
  const ids = [...new Set(input.bookIds)];
  check(ids.length >= 1 && ids.length <= maxBookBatch);
  enqueue(db, actor, (tx) => {
    const found = ids.map((id) => requireBook(tx, id));
    if (lentAmong(tx, ids, only?.copyIds)) throw new LocalRefusal("copy_lent");
    const [first] = found;
    if (!first) throw new LocalRefusal("not_found");
    return {
      kind: "remove",
      intent: { bookIds: ids, ...(only && { only }) },
      tables: removedTables,
      refs: { bookId: first.id, title: first.title, count: ids.length },
      // A return still waiting is what freed a copy.
      dependsOn: lastWaiting(
        tx,
        actor.userId,
        (c) => c.kind === "return" && ids.includes(c.refs.bookId),
      ),
    };
  });
}

/**
 * Moves copies, each to a place or to none (null). Builds on no other move:
 * they are sent in order, so the last one wins, and a refused one must not
 * take a later one along.
 */
export function moveCopies(
  db: LocalDb,
  actor: Actor,
  moves: { copyId: string; locationId: string | null }[],
) {
  db.transaction((tx) => {
    const paths = pathsOf(loadLocations(tx));
    for (const { copyId, locationId } of moves) {
      const found = tx.select().from(copy).where(eq(copy.id, copyId)).get();
      const place = locationId === null ? null : paths.get(locationId);
      if (!found || place === undefined) throw new LocalRefusal("not_found");
      const { id: bookId, title } = requireBook(tx, found.bookId);
      insertChange(tx, actor, {
        kind: "moveCopy",
        intent: { bookId, copyId, locationId },
        tables: ["copy"],
        refs: { bookId, title, copyId, place },
        dependsOn: null,
      });
    }
  });
  dataChanged();
}

/**
 * Puts a book right before or after another one the person wants to read. Does
 * nothing when it stands there already, or when either is not on the list any
 * more. Takes the place of the move made last when that was of the same book
 * and no run is sending it; it is queued at the end, as its neighbour may have been
 * wanted only since.
 */
export function moveWanted(
  db: LocalDb,
  actor: Actor,
  { bookId, beside }: { bookId: string; beside: Beside },
) {
  const moves = db.transaction((tx) => {
    const list = wantedBooks(tx, actor.userId);
    if (!placeWanted(list, bookId, beside)?.length) return false;
    const { title } = requireBook(tx, bookId);
    const seq = lastWaiting(tx, actor.userId, (c) => c.kind === "wantPlace");
    const last = seq === null ? undefined : rowOf(tx, seq);
    if (
      last?.kind === "wantPlace" &&
      last.intent.bookId === bookId &&
      !last.sending
    ) {
      tx.delete(queuedChange).where(eq(queuedChange.seq, last.seq)).run();
    }
    insertChange(tx, actor, {
      kind: "wantPlace",
      intent: { bookId, ...beside },
      tables: ["reading"],
      refs: { bookId, title },
      // Sent after the changes made before it, and dropped by itself when the
      // server knows one of the two books as not wanted.
      dependsOn: null,
    });
    return true;
  });
  if (moves) dataChanged();
}

/** A bookmark as it is set; `id` names one there is already, or was. */
export type MarkDraft = Omit<Intents["markPut"], "id"> & { id?: string };

const isMarkChange =
  (id: string) =>
  (c: Change): boolean =>
    (c.kind === "markPut" || c.kind === "markDelete") && c.intent.id === id;

function markRefs(
  db: LocalDb,
  input: {
    bookId: string;
    format: string;
    locator: string;
    time?: number | null;
    note?: string | null;
    kind?: "bookmark" | "highlight";
  },
) {
  const found = findBook(db, input.bookId);
  return {
    bookId: input.bookId,
    title: found?.title ?? "",
    page: markPage(input, found?.pageCount ?? null),
    time: input.time ?? null,
    note: input.note ?? null,
    passage:
      input.kind === "highlight"
        ? (parseEpubPlace(input.locator)?.text.highlight ?? "")
        : null,
  };
}

/**
 * Sets a bookmark or highlight, changes it, or brings back a removed one;
 * returns its id. For one that exists only the note changes, and a highlight's
 * colour and sharing.
 */
export function putMark(db: LocalDb, actor: Actor, input: MarkDraft) {
  check((input.note?.length ?? 0) <= maxMarkNote);
  return enqueue(db, actor, (tx) => {
    requireBook(tx, input.bookId);
    const id = input.id ?? actor.newId();
    return {
      kind: "markPut",
      intent: { ...input, id },
      tables: [],
      refs: markRefs(tx, input),
      dependsOn: lastWaiting(tx, actor.userId, isMarkChange(id)),
    };
  }).intent.id;
}

/**
 * Writes the note of a mark and leaves the rest as it is now; false when the
 * mark is gone, which a note must not bring back.
 */
export function noteMark(db: LocalDb, actor: Actor, id: string, note: string) {
  const found = db.select().from(mark).where(eq(mark.id, id)).get();
  if (!found) return false;
  if ((note.trim() || null) === found.note) return true;
  const { createdAt: _, kind, colour, shared, ...rest } = found;
  putMark(db, actor, {
    ...rest,
    note,
    ...(kind === "highlight" && colour && { kind, colour, shared }),
  });
  return true;
}

export function removeMark(db: LocalDb, actor: Actor, input: { id: string }) {
  enqueue(db, actor, (tx) => {
    const found = tx.select().from(mark).where(eq(mark.id, input.id)).get();
    if (!found) throw new LocalRefusal("not_found");
    return {
      kind: "markDelete",
      intent: { id: input.id },
      tables: [],
      refs: markRefs(tx, found),
      dependsOn: lastWaiting(tx, actor.userId, isMarkChange(input.id)),
    };
  });
}

/** Sets or updates the signed-in person's yearly reading goal. */
export function setReadingGoal(
  db: LocalDb,
  actor: Actor,
  input: { year: number; books: number | null; pages: number | null },
) {
  check(Number.isInteger(input.year) && input.year >= 0 && input.year <= 9999);
  check(input.books !== null || input.pages !== null);
  check(
    input.books === null ||
      (Number.isInteger(input.books) &&
        input.books >= 1 &&
        input.books <= maxGoalBooks),
  );
  check(
    input.pages === null ||
      (Number.isInteger(input.pages) &&
        input.pages >= 1 &&
        input.pages <= maxGoalPages),
  );
  enqueue(db, actor, () => ({
    kind: "goal",
    intent: {
      year: input.year,
      books: input.books,
      pages: input.pages,
      id: actor.newId(),
    },
    tables: ["readingGoal"],
    refs: { year: input.year },
    dependsOn: null,
  }));
}

/** Removes the signed-in person's yearly reading goal, if one exists. */
export function removeReadingGoal(
  db: LocalDb,
  actor: Actor,
  input: { year: number },
) {
  check(Number.isInteger(input.year) && input.year >= 0 && input.year <= 9999);
  enqueue(db, actor, () => ({
    kind: "goal",
    intent: {
      year: input.year,
      books: null,
      pages: null,
      id: actor.newId(),
    },
    tables: ["readingGoal"],
    refs: { year: input.year },
    dependsOn: null,
  }));
}
