// Changes the user can make offline. Each is applied to the local copy at
// once and kept as an intent that sync.ts turns into the API call that makes
// it on the server. The local
// effect follows the rules of apps/server/src/features/reading/service.ts,
// features/loans/service.ts, features/books/service.ts and
// features/books/remove.ts with the same ids, so once the server accepted a
// change, the next pull brings the rows the phone already shows.

import {
  dayEntry,
  finishesBook,
  latestDay,
  maxBookBatch,
  maxContactName,
  maxDuration,
  maxGoalBooks,
  maxGoalPages,
  maxLoanNote,
  maxPages,
  maxReviewNote,
  raisesProgress,
  startsNewReadThrough,
  type UndoFinish,
} from "@hootshelf/core";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { applyChange } from "./apply.ts";
import {
  activeLoan,
  type Current,
  currentReading,
  deleteEntry,
  endsBeforeStart,
  findBook,
  isBeyondEnd,
  isReviewable,
  lentAmong,
  noReview,
  ownEntry,
  progressOf,
  readingOwner,
  reopensWithout,
  totalsFor,
} from "./queue-lookups.ts";
import {
  type ActiveStatus,
  asChange,
  type Change,
  type ContactInput,
  type Intents,
  type NewChange,
  type Of,
  type Refs,
  type Reopened,
  type Seen,
} from "./queue-types.ts";
import {
  book,
  type ChangeKind,
  contact,
  copy,
  type LocalDb,
  loan,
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

type ProgressInput = {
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
      ...(finishes ? { finishes: true as const } : {}),
    },
    dependsOn: progressParent(tx, actor.userId, found.id),
  };
}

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

/** The waiting automatic changes of an entry, oldest first. */
const waitingAutomatic = (db: LocalDb, progressId: string) =>
  db
    .select()
    .from(queuedChange)
    .where(
      and(eq(queuedChange.state, "waiting"), eq(queuedChange.kind, "progress")),
    )
    .orderBy(asc(queuedChange.seq))
    .all()
    .map(asChange)
    .filter(
      (change): change is Of<"progress"> =>
        change.kind === "progress" &&
        change.refs.automatic === true &&
        change.refs.progressId === progressId,
    );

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
      deleteEntry(tx, actor.userId, found, entry);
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
      reapplyWaiting(tx);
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
      },
      dependsOn: readingParent(tx, actor.userId, found.id),
    };
  }).refs.readingId;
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
      c.refs.readingId === readingId,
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
 * back: reviews of its read-through that no run is sending. Nothing builds on
 * a review, so they leave no dependants behind. Null when anything else
 * builds on the finish.
 */
function takenBackWith(db: LocalDb, change: Of<"finish">) {
  const built = dependants(db, change.seq);
  const reviews = built.filter(
    (c) =>
      c.kind === "review" &&
      !c.sending &&
      c.refs.readingId === change.refs.readingId,
  );
  return reviews.length === built.length ? reviews : null;
}

/**
 * Whether forgetting the waiting finish can give the copy back as it was:
 * no run is sending it, it has never been tried (so it cannot have reached
 * the server with a lost answer), nothing but reviews of its read-through
 * builds on it (they go with it), and the read-through had no end before, so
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
function revertFinish(db: LocalDb, { intent, refs }: Of<"finish">) {
  if (intent.ifCurrent === null) {
    db.delete(readingProgress)
      .where(eq(readingProgress.readingId, intent.id))
      .run();
    db.delete(reading).where(eq(reading.id, intent.id)).run();
  } else {
    db.update(reading)
      .set({ status: intent.ifCurrent.status, endedOn: null, ...noReview })
      .where(eq(reading.id, refs.readingId))
      .run();
    db.delete(readingProgress)
      .where(eq(readingProgress.id, refs.progressId))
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
 * of the read-through builds on it, it is forgotten with them: nothing is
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
      for (const review of takenBackWith(tx, finish) ?? []) {
        tx.delete(queuedChange).where(eq(queuedChange.seq, review.seq)).run();
      }
      tx.delete(queuedChange).where(eq(queuedChange.seq, finish.seq)).run();
      revertFinish(tx, finish);
      reapplyWaiting(tx);
      return "discarded";
    }
    if (input.undo.kind === "clear") return "needs-server";
    insertChange(tx, actor, {
      kind: "reopen",
      intent: {
        bookId: found.id,
        status: input.undo.status,
        ifCurrent: { id: current.id, status: "read" },
      },
      tables: ["reading", "readingProgress"],
      refs: { bookId: found.id, title: found.title, readingId: current.id },
      dependsOn: readingParent(tx, actor.userId, found.id),
    });
    return "queued";
  });
  if (done !== "needs-server") dataChanged();
  return done;
}

/**
 * Sets, changes or clears (null) the rating, the note or both of one of the
 * user's finished or abandoned read-throughs, as the server's `setReview`. A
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
  },
) {
  const note =
    input.note === undefined ? undefined : input.note?.trim() || null;
  check(
    (input.rating == null ||
      (Number.isInteger(input.rating) &&
        input.rating >= 1 &&
        input.rating <= 5)) &&
      (note == null || note.length <= maxReviewNote),
  );
  enqueue(db, actor, (tx) => {
    const found = requireBook(tx, input.bookId);
    const target = readingOwner(tx, input.readingId);
    if (target?.userId !== actor.userId || target.bookId !== found.id) {
      throw new LocalRefusal("not_found");
    }
    if (!isReviewable(tx, input.readingId)) {
      throw new LocalRefusal("not_finished");
    }
    return {
      kind: "review",
      intent: {
        bookId: found.id,
        readingId: input.readingId,
        ...(input.rating !== undefined && { rating: input.rating }),
        ...(note !== undefined && { note }),
      },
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
    };
  });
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
 * as the web's "Edit loan"; it reopens a returned loan only for an
 * `endedOn` of null (`reopenLoan`). Only what differs from the copy is queued,
 * so that the rest stays as others have changed it meanwhile.
 */
export function editLoan(
  db: LocalDb,
  actor: Actor,
  input: {
    loanId: string;
    contact: ContactInput;
    startedOn: string;
    endedOn?: string | null;
    dueOn: string | null;
    note: string;
  },
) {
  const note = input.note.trim() || null;
  const name = "name" in input.contact ? input.contact.name.trim() : null;
  check(
    isDay(input.startedOn) &&
      (input.endedOn == null || isDay(input.endedOn)) &&
      (input.dueOn === null || isDay(input.dueOn)) &&
      (note?.length ?? 0) <= maxLoanNote &&
      (name === null || (name.length > 0 && name.length <= maxContactName)),
  );
  enqueue(db, actor, (tx) => {
    const found = tx
      .select({
        contactId: loan.contactId,
        startedOn: loan.startedOn,
        endedOn: loan.endedOn,
        dueOn: loan.dueOn,
        note: loan.note,
        copyId: loan.copyId,
        bookId: book.id,
        title: book.title,
      })
      .from(loan)
      .innerJoin(book, eq(book.id, loan.bookId))
      .where(eq(loan.id, input.loanId))
      .get();
    if (!found) throw new LocalRefusal("not_found");
    const endedOn = found.endedOn === null ? undefined : input.endedOn;
    if (endedOn === null && found.copyId && activeLoan(tx, found.copyId)) {
      throw new LocalRefusal("copy_lent");
    }
    if (endedOn && endedOn < input.startedOn) {
      throw new LocalRefusal("ends_before_start");
    }
    if (input.dueOn !== null && input.dueOn < input.startedOn) {
      throw new LocalRefusal("due_before_start");
    }
    let person: ContactInput | undefined;
    let contactName: string;
    if ("id" in input.contact) {
      const known = tx
        .select()
        .from(contact)
        .where(eq(contact.id, input.contact.id))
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
      intent: {
        loanId: input.loanId,
        ...(person && { contact: person }),
        ...(input.startedOn !== found.startedOn && {
          startedOn: input.startedOn,
        }),
        ...(endedOn !== undefined && endedOn !== found.endedOn && { endedOn }),
        ...(input.dueOn !== found.dueOn && { dueOn: input.dueOn }),
        ...(note !== found.note && { note }),
      },
      tables: person && "name" in person ? ["loan", "contact"] : ["loan"],
      refs: {
        bookId: found.bookId,
        title: found.title,
        loanId: input.loanId,
        contactName,
        ...(person && "name" in person ? { contactId: actor.newId() } : {}),
      },
      // The lend that made the loan, or the change of it this one follows.
      dependsOn: lastWaiting(
        tx,
        actor.userId,
        (c) =>
          (c.kind === "lend" || c.kind === "return" || c.kind === "editLoan") &&
          c.refs.loanId === input.loanId,
      ),
    };
  });
}

/** Takes a loan marked returned back to lent out or borrowed, as the web's "Edit loan" clearing the return day. */
export function reopenLoan(
  db: LocalDb,
  actor: Actor,
  input: { loanId: string },
) {
  const found = db.select().from(loan).where(eq(loan.id, input.loanId)).get();
  if (!found) throw new LocalRefusal("not_found");
  editLoan(db, actor, {
    loanId: found.id,
    contact: { id: found.contactId },
    startedOn: found.startedOn,
    endedOn: null,
    dueOn: found.dueOn,
    note: found.note ?? "",
  });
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

/**
 * Whether a refusal drops the change instead of listing it under "Not sent":
 * automatic progress, and a removal an earlier app version queued as building
 * on the change that made the entry.
 */
function droppedWhenRefused(change: Change, code: string): boolean {
  switch (change.kind) {
    case "progress":
      return change.refs.automatic === true;
    case "removeProgress":
      return code === dependsOnRefused;
    case "status":
    case "finish":
    case "reopen":
    case "review":
    case "lend":
    case "return":
    case "editLoan":
    case "pageCount":
    case "remove":
    case "goal":
      return false;
  }
}

/** The code of a change refused because one it builds on was not accepted. */
export const dependsOnRefused = "depends_on_refused";

/** How often in a row the server may fail on a change before it counts as stuck. */
export const stuckAfter = 3;

const rowOf = (db: LocalDb, seq: number) => {
  const row = db
    .select()
    .from(queuedChange)
    .where(eq(queuedChange.seq, seq))
    .get();
  return row && asChange(row);
};

/**
 * A run takes the change for sending: it counts the attempt, and until the
 * run releases or settles it, `logPageReached` and `logTimeReached` leave it
 * alone.
 */
export function takeForSending(db: LocalDb, change: Change, now: number) {
  db.update(queuedChange)
    .set({ attempts: change.attempts + 1, lastAttemptAt: now, sending: true })
    .where(eq(queuedChange.seq, change.seq))
    .run();
}

/**
 * Gives a change back unsent, when no answer came or `failure`, an error that
 * may pass, which counts towards holding it back and towards it being stuck.
 * Raises of the same automatic entry queued while it was out are folded into
 * it, so that one change waits per entry.
 */
export function releaseChange(
  db: LocalDb,
  seq: number,
  failure?: { code: string; message: string },
) {
  db.transaction((tx) => {
    const change = rowOf(tx, seq);
    if (!change) return;
    let { intent, tables } = change;
    if (change.kind === "progress" && change.refs.automatic) {
      const later = waitingAutomatic(tx, change.refs.progressId).filter(
        (c) => c.seq > seq,
      );
      for (const raise of later) {
        intent = { ...intent, ...raise.intent };
        tables = [...new Set([...tables, ...raise.tables])];
      }
      if (later.length > 0) {
        tx.delete(queuedChange)
          .where(
            inArray(
              queuedChange.seq,
              later.map((c) => c.seq),
            ),
          )
          .run();
      }
    }
    tx.update(queuedChange)
      .set({
        intent,
        tables,
        sending: false,
        ...(failure
          ? {
              failures: change.failures + 1,
              errorCode: failure.code,
              errorMessage: failure.message,
            }
          : {}),
      })
      .where(eq(queuedChange.seq, seq))
      .run();
  });
}

/** Releases what a run that ended with the app left marked as being sent. */
export function releaseAll(db: LocalDb) {
  const sending = db
    .select({ seq: queuedChange.seq })
    .from(queuedChange)
    .where(eq(queuedChange.sending, true))
    .all();
  for (const { seq } of sending) releaseChange(db, seq);
}

/**
 * Takes the change out of the waiting ones, and when it was not accepted, the
 * waiting changes that build on it, directly or not: those are refused with
 * `dependsOnRefused` without being sent. A refused change is kept with its
 * error for the "Not sent" list, except an automatic entry, which is dropped:
 * the person never made it by hand. The next pull brings the tables they
 * touched as the server has them.
 */
function takeOut(
  tx: LocalDb,
  change: Change,
  error?: { code: string; message: string },
) {
  const pending = [{ change, error }];
  for (let item = pending.shift(); item; item = pending.shift()) {
    const { change: next, error: refusal } = item;
    tx.delete(syncHash).where(inArray(syncHash.tableName, next.tables)).run();
    const row = eq(queuedChange.seq, next.seq);
    if (refusal && !droppedWhenRefused(next, refusal.code)) {
      tx.update(queuedChange)
        .set({
          state: "refused",
          errorCode: refusal.code,
          errorMessage: refusal.message,
          sending: false,
        })
        .where(row)
        .run();
    } else {
      tx.delete(queuedChange).where(row).run();
    }
    if (!refusal) continue;
    const dependants = tx
      .select()
      .from(queuedChange)
      .where(
        and(
          eq(queuedChange.state, "waiting"),
          eq(queuedChange.dependsOn, next.seq),
        ),
      )
      .orderBy(asc(queuedChange.seq))
      .all()
      .map(asChange);
    for (const dependant of dependants) {
      pending.push({
        change: dependant,
        error: {
          code: dependsOnRefused,
          message: "It builds on a change that was not accepted.",
        },
      });
    }
  }
}

/**
 * Settles a change the server answered: gone when accepted, refused with the
 * server's error otherwise, taking the changes that build on it along. Tells
 * no subscribers: the run does once it is done.
 */
export function settleChange(
  db: LocalDb,
  seq: number,
  refusal?: { code: string; message: string },
) {
  db.transaction((tx) => {
    const change = rowOf(tx, seq);
    if (change) takeOut(tx, change, refusal);
  });
}

const waiting = (db: LocalDb) =>
  db
    .select()
    .from(queuedChange)
    .where(eq(queuedChange.state, "waiting"))
    .orderBy(asc(queuedChange.seq))
    .all()
    .map(asChange);

/** Applies every waiting change again, in order, on top of a pull. */
export function reapplyWaiting(db: LocalDb) {
  for (const change of waiting(db)) applyChange(db, change);
}

/** How many changes wait to be sent. */
export function waitingCount(db: LocalDb) {
  return (
    db
      .select({ n: count() })
      .from(queuedChange)
      .where(eq(queuedChange.state, "waiting"))
      .get()?.n ?? 0
  );
}

/** The oldest waiting change, which decides when a run can send anything. */
export function firstWaiting(db: LocalDb) {
  const row = db
    .select({
      failures: queuedChange.failures,
      lastAttemptAt: queuedChange.lastAttemptAt,
    })
    .from(queuedChange)
    .where(eq(queuedChange.state, "waiting"))
    .orderBy(asc(queuedChange.seq))
    .limit(1)
    .get();
  return row ?? null;
}

/**
 * The read-throughs, progress entries and loans whose rows in the copy the
 * server has not confirmed: changes still waiting to be sent create or change
 * them, or a refused change did and no pull has brought the server's rows
 * since. A read-through counts when progress waits to be added to it.
 */
export function waitingIds(db: LocalDb) {
  const ids = {
    readings: new Set<string>(),
    progress: new Set<string>(),
    loans: new Set<string>(),
  };
  const pulled = new Set(
    db
      .select({ name: syncHash.tableName })
      .from(syncHash)
      .all()
      .map((row) => row.name),
  );
  const unconfirmed = db
    .select()
    .from(queuedChange)
    .orderBy(asc(queuedChange.seq))
    .all()
    .map(asChange)
    .filter(
      (change) =>
        change.state === "waiting" ||
        change.tables.some((table) => !pulled.has(table)),
    );
  for (const change of unconfirmed) {
    switch (change.kind) {
      case "pageCount":
      case "remove":
      case "goal":
        break;
      case "lend":
      case "return":
      case "editLoan":
        ids.loans.add(change.refs.loanId);
        break;
      case "status":
      case "reopen":
      case "review":
        ids.readings.add(change.refs.readingId);
        break;
      case "progress":
      case "finish":
        ids.readings.add(change.refs.readingId);
        ids.progress.add(change.refs.progressId);
        break;
      case "removeProgress":
        ids.readings.add(change.refs.readingId);
        break;
      default: {
        const unhandled: never = change;
        return unhandled;
      }
    }
  }
  return ids;
}

/**
 * What a change was to do, with everything typed into it: discarding a change
 * must not delete what was never shown.
 */
type Attempt =
  | { kind: "status"; status: ActiveStatus; date: string }
  | {
      kind: "progress";
      page: number | null;
      time: number | null;
      date: string;
      pageCount: number | null;
    }
  | { kind: "finish"; date: string | null; pageCount: number | null }
  | { kind: "reopen"; status: Reopened }
  | { kind: "review"; rating: number | null; note: string | null }
  | {
      kind: "lend";
      contactName: string;
      date: string;
      dueOn: string | null;
      note: string | null;
    }
  | { kind: "return"; contactName: string; date: string }
  | {
      kind: "editLoan";
      contactName: string;
      startedOn: string | null;
      endedOn: string | null;
      dueOn: string | null;
      note: string | null;
    }
  | { kind: "pageCount"; pageCount: number }
  /** `count`: how many books, the one named among them. */
  | { kind: "remove"; count: number }
  | {
      kind: "goal";
      year: number;
      removed: boolean;
      books: number | null;
      pages: number | null;
    }
  | {
      kind: "removeProgress";
      page: number | null;
      time: number | null;
      date: string;
    };

/** A change the server refused, as the "Not sent" list shows it. */
export type RefusedChange = Attempt & {
  id: number;
  book: { id: string; title: string } | null;
  /** When the user made the change, in milliseconds. */
  queuedAt: number;
  error: { code: string; message: string };
};

/** A waiting change the server failed on `failures` times in a row. */
export type StuckChange = RefusedChange & { failures: number };

function attemptOf(change: Change): Attempt {
  switch (change.kind) {
    case "status":
      return {
        kind: "status",
        status: change.intent.status,
        date: change.intent.date,
      };
    case "progress":
      return {
        kind: "progress",
        page: change.intent.page ?? null,
        time: change.intent.time ?? null,
        date: change.intent.date,
        pageCount: change.intent.pageCount ?? null,
      };
    case "finish":
      return {
        kind: "finish",
        date: change.intent.date,
        pageCount: change.intent.pageCount ?? null,
      };
    case "reopen":
      return { kind: "reopen", status: change.intent.status };
    case "review":
      return {
        kind: "review",
        rating: change.intent.rating ?? null,
        note: change.intent.note ?? null,
      };
    case "lend":
      return {
        kind: "lend",
        contactName: change.refs.contactName,
        date: change.intent.startedOn,
        dueOn: change.intent.dueOn ?? null,
        note: change.intent.note,
      };
    case "return":
      return {
        kind: "return",
        contactName: change.refs.contactName,
        date: change.intent.endedOn,
      };
    case "editLoan":
      return {
        kind: "editLoan",
        contactName: change.refs.contactName,
        startedOn: change.intent.startedOn ?? null,
        endedOn: change.intent.endedOn ?? null,
        dueOn: change.intent.dueOn ?? null,
        note: change.intent.note ?? null,
      };
    case "pageCount":
      return { kind: "pageCount", pageCount: change.intent.pageCount };
    case "remove":
      return { kind: "remove", count: change.refs.count };
    case "goal":
      return {
        kind: "goal",
        year: change.intent.year,
        removed: change.intent.books === null && change.intent.pages === null,
        books: change.intent.books,
        pages: change.intent.pages,
      };
    case "removeProgress":
      return {
        kind: "removeProgress",
        page: change.refs.page,
        time: change.refs.time,
        date: change.refs.date,
      };
  }
}

const listed = (change: Change): RefusedChange => ({
  ...attemptOf(change),
  id: change.seq,
  book:
    change.kind === "goal"
      ? null
      : { id: change.refs.bookId, title: change.refs.title },
  queuedAt: change.queuedAt,
  error: { code: change.errorCode ?? "", message: change.errorMessage ?? "" },
});

/** The changes the server refused, oldest first. */
export function listRefused(db: LocalDb): RefusedChange[] {
  return db
    .select()
    .from(queuedChange)
    .where(eq(queuedChange.state, "refused"))
    .orderBy(asc(queuedChange.seq))
    .all()
    .map((row) => listed(asChange(row)));
}

/**
 * The waiting changes the server failed on at least `stuckAfter` times in a
 * row, oldest first. Until one is sent or discarded, the changes after it
 * wait behind it.
 */
export function listStuck(db: LocalDb): StuckChange[] {
  return waiting(db)
    .filter((change) => change.failures >= stuckAfter)
    .map((change) => ({ ...listed(change), failures: change.failures }));
}

/**
 * Forgets a refused change. Its effect needs no undoing: the pull after the
 * refusal restores what it touched.
 */
export function discardRefused(db: LocalDb, id: number) {
  db.delete(queuedChange)
    .where(and(eq(queuedChange.seq, id), eq(queuedChange.state, "refused")))
    .run();
  dataChanged();
}

/**
 * Lets the next run try a stuck change again at once, as if it had not failed
 * yet. A refresh should follow. The change shows as stuck again only after
 * it fails `stuckAfter` more times.
 */
export function retryStuck(db: LocalDb, id: number) {
  db.update(queuedChange)
    .set({ failures: 0, lastAttemptAt: null })
    .where(
      and(
        eq(queuedChange.seq, id),
        eq(queuedChange.state, "waiting"),
        eq(queuedChange.sending, false),
      ),
    )
    .run();
  dataChanged();
}

/**
 * Gives up on a stuck change that no run is sending: it is forgotten, and the
 * waiting changes that build on it are refused. Its effect stays in the copy
 * until the next pull, which brings what it touched as the server has it, so
 * a refresh should follow.
 */
export function discardStuck(db: LocalDb, id: number) {
  db.transaction((tx) => {
    const change = rowOf(tx, id);
    if (change?.state !== "waiting" || change.sending) return;
    // Taken out as refused, so that what builds on it is refused too, and
    // then forgotten.
    takeOut(tx, change, {
      code: "discarded",
      message: "Discarded on this device.",
    });
    tx.delete(queuedChange).where(eq(queuedChange.seq, id)).run();
  });
  dataChanged();
}
