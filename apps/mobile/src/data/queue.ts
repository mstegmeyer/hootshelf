// Changes the user can make offline. Each is applied to the local copy at
// once and kept as an intent that sync.ts turns into the API call that makes
// it on the server. The local
// effect follows the rules of apps/server/src/features/reading/service.ts,
// features/loans/service.ts, features/books/service.ts and
// features/books/remove.ts with the same ids, so once the server accepted a
// change, the next pull brings the rows the phone already shows.

import {
  dayEntry,
  fold,
  maxDuration,
  maxReviewNote,
  raisesProgress,
  type UndoFinish,
} from "@hootshelf/core";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  or,
} from "drizzle-orm";
import type { InferRequestType } from "hono/client";
import type { createApi } from "./api.ts";
import {
  audioChapter,
  audioTrack,
  book,
  bookFile,
  bookIdentifier,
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
import { latestEntry } from "./share.ts";
import { dataChanged } from "./version.ts";

type Api = ReturnType<typeof createApi>;
type ReadingBook = Api["reading"]["books"][":bookId"];
type ApiBodies = {
  status: InferRequestType<ReadingBook["$put"]>["json"];
  progress: InferRequestType<ReadingBook["progress"]["$post"]>["json"];
  finish: InferRequestType<ReadingBook["finish"]["$post"]>["json"];
  reopen: InferRequestType<ReadingBook["reopen"]["$post"]>["json"];
  review: InferRequestType<ReadingBook["review"]["$put"]>["json"];
  lend: InferRequestType<Api["loans"]["lent"]["$post"]>["json"];
  return: InferRequestType<Api["loans"][":id"]["return"]["$post"]>["json"];
  pageCount: InferRequestType<Api["books"][":id"]["$patch"]>["json"];
  remove: InferRequestType<Api["books"]["remove"]["$post"]>["json"];
};

type ReadingStatus = (typeof reading.$inferSelect)["status"];
export type ActiveStatus = Exclude<ReadingStatus, "read">;
type Seen = { id: string; status: ReadingStatus } | null;
/** The statuses undoing a finish gives back. */
type Reopened = Extract<UndoFinish, { kind: "reopen" }>["status"];
const noReview = { rating: null, note: null };
type ContactInput = { id: string } | { name: string };

// What each change asks of the server: the request's body, and the book or
// loan its path names. The API makes everything a replay needs optional; the
// queue always sends it. Intersecting with the API's types still checks every
// body against them.
//
// A new kind also needs (not checked by the compiler): every synced table its
// apply function writes to listed in `tables`, any `dependsOn` link from other
// kinds' enqueuers, and its server error codes in `reason`
// (`apps/mobile/src/features/sync/not-sent-screen.tsx`).
type Intents = {
  status: {
    bookId: string;
    status: ActiveStatus;
    date: string;
    id: string;
    ifCurrent: Seen;
  } & ApiBodies["status"];
  progress: {
    bookId: string;
    date: string;
    page?: number;
    time?: number;
    pageCount?: number;
    duration?: number;
    id: string;
    readingId: string;
    automatic?: true;
  } & ApiBodies["progress"];
  finish: {
    bookId: string;
    date: string | null;
    pageCount?: number;
    id: string;
    ifCurrent: Seen;
  } & ApiBodies["finish"];
  reopen: {
    bookId: string;
    status: Reopened;
    ifCurrent: { id: string; status: "read" };
  } & ApiBodies["reopen"];
  /** A field left out stays as it is, as on the server. */
  review: {
    bookId: string;
    rating?: number | null;
    note?: string | null;
    readingId: string;
  } & ApiBodies["review"];
  lend: {
    copyId: string;
    contact: ContactInput;
    startedOn: string;
    note: string | null;
    id: string;
  } & ApiBodies["lend"];
  return: { loanId: string; endedOn: string } & ApiBodies["return"];
  pageCount: { bookId: string; pageCount: number } & ApiBodies["pageCount"];
  remove: { bookIds: string[] } & ApiBodies["remove"];
};

type About = { bookId: string; title: string };
type Refs = {
  /** `readingId`: the read-through the change creates or changes. */
  status: About & { readingId: string };
  /** `automatic`: the day's entry the reader raises; a refusal drops it. */
  progress: About & {
    readingId: string;
    progressId: string;
    automatic?: true;
  };
  /**
   * `progressId` names the final entry on the phone only: the server makes
   * its own id for it.
   */
  finish: About & { readingId: string; progressId: string };
  /** `readingId`: the read-through that gets its status from before back. */
  reopen: About & { readingId: string };
  /** `readingId`: the finished or abandoned read-through that is reviewed. */
  review: About & { readingId: string };
  /**
   * `contactId` names a person the server finds or makes by name, on the
   * phone only, until the next pull brings the server's.
   */
  lend: About & { loanId: string; contactName: string; contactId?: string };
  return: About & { loanId: string; contactName: string };
  pageCount: About;
  /** The first of the books, and how many there are. */
  remove: About & { count: number };
};

type NewChange = {
  [K in ChangeKind]: {
    kind: K;
    intent: Intents[K];
    tables: (typeof queuedChange.$inferSelect)["tables"];
    refs: Refs[K];
    dependsOn: number | null;
  };
}[ChangeKind];

/** A queued change with its intent and refs typed by its kind. */
export type QueuedChange = Omit<
  typeof queuedChange.$inferSelect,
  "kind" | "intent" | "refs"
> &
  NewChange;

/** Types a row of the queue by its kind. */
export const asChange = (row: typeof queuedChange.$inferSelect) =>
  row as QueuedChange;

type Change = QueuedChange;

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
  | "ends_before_start";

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

const isPage = (value: number, min: number) =>
  Number.isInteger(value) && value >= min && value <= 100_000;

const isTime = (value: number) =>
  Number.isInteger(value) && value >= 0 && value <= maxDuration;

const isLength = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= maxDuration;

const endsBeforeStart = (startedOn: string | null, endedOn: string | null) =>
  startedOn !== null && endedOn !== null && endedOn < startedOn;

const findBook = (db: LocalDb, bookId: string) =>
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

function requireBook(db: LocalDb, bookId: string) {
  const found = findBook(db, bookId);
  if (!found) throw new LocalRefusal("not_found");
  return found;
}

/** The user's newest read-through of a book: their current status. */
const currentReading = (db: LocalDb, userId: string, bookId: string) =>
  db
    .select()
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .limit(1)
    .get();

type Current = ReturnType<typeof currentReading>;

const seenOf = (current: Current): Seen =>
  current ? { id: current.id, status: current.status } : null;

const isSeen = (current: Current, seen: Seen) =>
  current?.id === seen?.id && current?.status === seen?.status;

const readingOwner = (db: LocalDb, id: string) =>
  db
    .select({ userId: reading.userId, bookId: reading.bookId })
    .from(reading)
    .where(eq(reading.id, id))
    .get();

const loanCopy = (db: LocalDb, loanId: string) =>
  db.select({ copyId: loan.copyId }).from(loan).where(eq(loan.id, loanId)).get()
    ?.copyId;

const activeLoan = (db: LocalDb, copyId: string) =>
  db
    .select({ id: loan.id })
    .from(loan)
    .where(and(eq(loan.copyId, copyId), isNull(loan.endedOn)))
    .get();

function completePageCount(
  db: LocalDb,
  found: { id: string; pageCount: number | null },
  pageCount: number | undefined,
) {
  if (found.pageCount !== null || !pageCount) return found.pageCount;
  db.update(book).set({ pageCount }).where(eq(book.id, found.id)).run();
  return pageCount;
}

function completeDuration(
  db: LocalDb,
  found: { id: string; duration: number | null },
  duration: number | undefined,
) {
  if (found.duration !== null || !duration) return found.duration;
  db.update(book).set({ duration }).where(eq(book.id, found.id)).run();
  return duration;
}

/** The book's totals, filled from what the change sent where the book has none. */
const totalsFor = (
  found: { pageCount: number | null; duration: number | null },
  input: { pageCount?: number; duration?: number },
) => ({
  pageCount: found.pageCount ?? input.pageCount ?? null,
  duration: found.duration ?? input.duration ?? null,
});

/** Whether the server would refuse the entry as beyond the end of the book. */
const isBeyondEnd = (
  { page, time }: { page?: number; time?: number },
  totals: { pageCount: number | null; duration: number | null },
) =>
  (page !== undefined && !!totals.pageCount && page > totals.pageCount) ||
  (time !== undefined && !!totals.duration && time > totals.duration);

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
};

/**
 * The waiting change a change of the book's reading builds on: the newest
 * status, finish or reopen of that book, which made the read-through what the
 * change expects.
 */
const readingParent = (db: LocalDb, userId: string, bookId: string) =>
  lastWaiting(
    db,
    userId,
    (c) => changesReading[c.kind] && c.refs.bookId === bookId,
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
  return enqueue(db, actor, (tx) => {
    const found = requireBook(tx, input.bookId);
    const current = currentReading(tx, actor.userId, found.id);
    if (current?.status === "read" && input.status === "abandoned") {
      throw new LocalRefusal("finished");
    }
    const id = actor.newId();
    const creates =
      !current ||
      current.status === "read" ||
      (current.status === "abandoned" && input.status === "want");
    if (
      !creates &&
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
        readingId: creates ? id : current.id,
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
    (c) => affectsProgress[c.kind] && c.refs.bookId === bookId,
  );

type ProgressInput = {
  bookId: string;
  date: string;
  pageCount?: number;
  duration?: number;
} & ({ page: number } | { time: number });

/**
 * Records the page or the time reached in the book the user is reading.
 * `pageCount` and `duration` are saved on a book that has none. Returns the
 * entry's id.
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
    tables: tablesWith(["readingProgress"], added),
    refs: {
      bookId: found.id,
      title: found.title,
      readingId: current.id,
      progressId: id,
    },
    dependsOn: progressParent(tx, actor.userId, found.id),
  };
}

/**
 * The page the user reached is beyond the book's page count because their
 * edition is longer: makes `page` the book's page count, then records it as
 * `logProgress` does, all or nothing. The entry builds on the page count's
 * change, so it reaches the server after it. Returns the entry's id.
 */
export function logProgressInEdition(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; date: string; page: number },
) {
  check(isPage(input.page, 1));
  checkProgress(input);
  const id = db.transaction((tx) => {
    insertChange(tx, actor, preparePageCount(tx, input.bookId, input.page));
    const progress = prepareProgress(tx, actor, input);
    insertChange(tx, actor, progress);
    return progress.refs.progressId;
  });
  dataChanged();
  return id;
}

/** The highest page logged for the book, by anyone. */
const highestPage = (db: LocalDb, bookId: string) =>
  db
    .select({ page: readingProgress.page })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .where(eq(reading.bookId, bookId))
    .orderBy(desc(readingProgress.page))
    .limit(1)
    .get()?.page ?? null;

/**
 * A change of the book's page count, as the book's edit on the server makes
 * it: refused below a page already logged.
 */
function preparePageCount(
  tx: LocalDb,
  bookId: string,
  pageCount: number,
): Extract<NewChange, { kind: "pageCount" }> {
  const found = requireBook(tx, bookId);
  const highest = highestPage(tx, found.id);
  if (highest !== null && pageCount < highest) {
    throw new LocalRefusal("beyond_last_page");
  }
  return {
    kind: "pageCount",
    intent: { bookId: found.id, pageCount },
    tables: ["book"],
    refs: { bookId: found.id, title: found.title },
    dependsOn: null,
  };
}

/** The tables a change writes to, with `book` when it saves a total on it. */
const tablesWith = (
  tables: (typeof queuedChange.$inferSelect)["tables"],
  added: { pageCount?: number; duration?: number },
): (typeof queuedChange.$inferSelect)["tables"] =>
  Object.keys(added).length > 0 ? [...tables, "book"] : tables;

const progressOf = (db: LocalDb, readingId: string) =>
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
    return queueAutomaticEntry(tx, actor, {
      found,
      current,
      id: dayEntry(entries, date)?.id ?? actor.newId(),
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
  if (!isDay(date) || !isTime(input.time) || input.time < 1) return null;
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
    return queueAutomaticEntry(tx, actor, {
      found,
      current,
      id: dayEntry(entries, date, "time")?.id ?? actor.newId(),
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
    date: string;
    reached: { page: number } | { time: number };
    added: { pageCount?: number };
  },
) {
  const { found, current, id, date, reached, added } = entry;
  const bookId = current.bookId;
  const waitingEntry = waitingAutomatic(tx, id).find((c) => !c.sending);
  const row = waitingEntry
    ? tx
        .update(queuedChange)
        .set({ intent: { ...waitingEntry.intent, ...reached } })
        .where(eq(queuedChange.seq, waitingEntry.seq))
        .returning()
        .get()
    : tx
        .insert(queuedChange)
        .values({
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
          },
          dependsOn: progressParent(tx, actor.userId, bookId),
          ...fresh(actor),
        })
        .returning()
        .get();
  applyChange(tx, asChange(row));
  return id;
}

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
    const row = tx
      .insert(queuedChange)
      .values({
        kind: "reopen",
        intent: {
          bookId: found.id,
          status: input.undo.status,
          ifCurrent: { id: current.id, status: "read" },
        },
        tables: ["reading", "readingProgress"],
        refs: { bookId: found.id, title: found.title, readingId: current.id },
        dependsOn: readingParent(tx, actor.userId, found.id),
        ...fresh(actor),
      } satisfies NewChange & ReturnType<typeof fresh>)
      .returning()
      .get();
    applyChange(tx, asChange(row));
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
          (c.kind === "status" || c.kind === "finish" || c.kind === "reopen") &&
          c.refs.readingId === input.readingId,
      ),
    };
  });
}

/** Whether a person exists only because a queued lend made them up. */
const isMadeUp = (db: LocalDb, contactId: string) =>
  db
    .select({ refs: queuedChange.refs })
    .from(queuedChange)
    .where(eq(queuedChange.kind, "lend"))
    .all()
    .some(({ refs }) => (refs as Refs["lend"]).contactId === contactId);

/**
 * A person as the server can find them later: by name when a queued lend
 * made them up, since the server never saw that id and the next pull replaces
 * it with its own.
 */
export function lastingContact(
  db: LocalDb,
  person: ContactInput,
): ContactInput {
  if (!("id" in person) || !isMadeUp(db, person.id)) return person;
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
    note?: string;
  },
) {
  const note = input.note?.trim() || null;
  const name = "name" in input.contact ? input.contact.name.trim() : null;
  check(
    isDay(input.startedOn) &&
      (note?.length ?? 0) <= 500 &&
      (name === null || (name.length > 0 && name.length <= 100)),
  );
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
      // The server never saw that id; it finds the person by name instead.
      person = isMadeUp(tx, known.id) ? { name: known.name } : { id: known.id };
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

/** The tables removing books writes to. */
const removedTables: (typeof queuedChange.$inferSelect)["tables"] = [
  "book",
  "bookIdentifier",
  "copy",
  "bookFile",
  "audioTrack",
  "audioChapter",
];

/** A loan of one of the household's copies of the books that is not returned. */
const lentAmong = (db: LocalDb, bookIds: string[]) =>
  db
    .select({ bookId: loan.bookId })
    .from(loan)
    .where(
      and(
        inArray(loan.bookId, bookIds),
        isNull(loan.endedOn),
        // A lent copy; a borrowed book has no copy of ours.
        isNotNull(loan.copyId),
      ),
    )
    .get();

/**
 * Removes every copy and file of the books, as the server's `removeBooks`:
 * a book that nobody has read or borrowed is deleted, the others stay in the
 * reading histories. Refused whole when a copy of one of them is lent out.
 */
export function removeBooks(
  db: LocalDb,
  actor: Actor,
  input: { bookIds: string[] },
) {
  const ids = [...new Set(input.bookIds)];
  check(ids.length >= 1 && ids.length <= 500);
  enqueue(db, actor, (tx) => {
    const found = ids.map((id) => requireBook(tx, id));
    if (lentAmong(tx, ids)) throw new LocalRefusal("copy_lent");
    const [first] = found;
    if (!first) throw new LocalRefusal("not_found");
    return {
      kind: "remove",
      intent: { bookIds: ids },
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

// The apply functions follow the server's rules step by step. Where the
// server would refuse, or the change is already in the data, they change
// nothing: running them again is always safe, and a change that no longer
// fits stays queued for the server to judge.

type Of<K extends ChangeKind> = Extract<Change, { kind: K }>;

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
  if (
    !current ||
    current.status === "read" ||
    (current.status === "abandoned" && intent.status === "want")
  ) {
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
  } else if (current.status !== intent.status) {
    const startedOn =
      intent.status === "reading"
        ? (current.startedOn ?? intent.date)
        : current.startedOn;
    const endedOn = intent.status === "abandoned" ? intent.date : null;
    if (endsBeforeStart(startedOn, endedOn)) return;
    db.update(reading)
      .set({
        status: intent.status,
        startedOn,
        endedOn,
        ...(intent.status === "abandoned" ? {} : noReview),
      })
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
  if (isInvalidEntry(intent, totalsFor(found, intent))) return;
  completePageCount(db, found, intent.pageCount);
  completeDuration(db, found, intent.duration);
  db.insert(readingProgress)
    .values({
      id: intent.id,
      readingId: intent.readingId,
      date: intent.date,
      page: intent.page ?? null,
      time: intent.time ?? null,
    })
    .run();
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
      .set(entry)
      .where(eq(readingProgress.id, intent.id))
      .run();
  } else {
    db.insert(readingProgress)
      .values({ id: intent.id, readingId, date, ...entry })
      .run();
  }
}

/** Whether the book's only form is an audiobook: no copy, no EPUB, no PDF. */
function isAudiobookOnly(db: LocalDb, bookId: string) {
  const hasCopy = db
    .select({ id: copy.id })
    .from(copy)
    .where(eq(copy.bookId, bookId))
    .get();
  const formats = db
    .select({ format: bookFile.format })
    .from(bookFile)
    .where(eq(bookFile.bookId, bookId))
    .all();
  return (
    !hasCopy &&
    formats.some((f) => f.format === "audio") &&
    formats.every((f) => f.format === "audio")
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
  if (!current) {
    db.insert(reading)
      .values({
        id: intent.id,
        userId,
        bookId: refs.bookId,
        status: "read",
        startedOn: null,
        endedOn: intent.date,
        createdAt: queuedAt,
      })
      .run();
  } else {
    // The final entry follows the finish date when that changes.
    if (current.status === "read") {
      deleteFinalEntry(db, current, { pageCount, duration });
    }
    db.update(reading)
      .set({ status: "read", endedOn: intent.date })
      .where(eq(reading.id, readingId))
      .run();
  }
  if (!intent.date) return;
  const latest = db
    .select(latestEntry)
    .from(reading)
    .where(eq(reading.id, readingId))
    .get();
  const unit =
    latest?.time != null ||
    (latest?.page == null && (!pageCount || isAudiobookOnly(db, refs.bookId)))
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
      })
      .run();
  }
}

/** Whether the read-through is finished or abandoned, so may have a review. */
const isReviewable = (db: LocalDb, readingId: string) => {
  const status = db
    .select({ status: reading.status })
    .from(reading)
    .where(eq(reading.id, readingId))
    .get()?.status;
  return status === "read" || status === "abandoned";
};

function applyReview(db: LocalDb, { intent, refs, userId }: Of<"review">) {
  const owner = readingOwner(db, intent.readingId);
  if (owner?.userId !== userId || owner.bookId !== refs.bookId) return;
  if (!isReviewable(db, intent.readingId)) return;
  const changes = {
    ...(intent.rating !== undefined && { rating: intent.rating }),
    ...(intent.note !== undefined && { note: intent.note?.trim() || null }),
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
    .set({ status: intent.status, endedOn: null, ...noReview })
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
      note: intent.note,
    })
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

/**
 * The server's rule for removing books: nothing when one is unknown or has a
 * copy lent out; otherwise their copies and files go, and each book nobody
 * has read or borrowed goes with its ISBNs.
 */
function applyRemove(db: LocalDb, { intent }: Of<"remove">) {
  const ids = intent.bookIds;
  const known = db
    .select({ id: book.id })
    .from(book)
    .where(inArray(book.id, ids))
    .all();
  if (known.length !== new Set(ids).size || lentAmong(db, ids)) return;
  const files = db
    .select({ id: bookFile.id })
    .from(bookFile)
    .where(inArray(bookFile.bookId, ids))
    .all()
    .map((file) => file.id);
  if (files.length > 0) {
    db.delete(audioTrack).where(inArray(audioTrack.fileId, files)).run();
    db.delete(audioChapter).where(inArray(audioChapter.fileId, files)).run();
    db.delete(bookFile).where(inArray(bookFile.id, files)).run();
  }
  db.delete(copy).where(inArray(copy.bookId, ids)).run();
  for (const id of ids) {
    if (isInHistories(db, id)) continue;
    db.delete(bookIdentifier).where(eq(bookIdentifier.bookId, id)).run();
    db.delete(book).where(eq(book.id, id)).run();
  }
}

function applyChange(db: LocalDb, change: Change) {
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
    default: {
      const unhandled: never = change;
      return unhandled;
    }
  }
}

/** Whether a refusal drops the change instead of listing it under "Not sent": automatic progress. */
function droppedWhenRefused(change: Change): boolean {
  switch (change.kind) {
    case "progress":
      return change.refs.automatic === true;
    case "status":
    case "finish":
    case "reopen":
    case "review":
    case "lend":
    case "return":
    case "pageCount":
    case "remove":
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
    if (refusal && !droppedWhenRefused(next)) {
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
        break;
      case "lend":
      case "return":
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
      default: {
        const unhandled: never = change;
        return unhandled;
      }
    }
  }
  return ids;
}

type Attempt =
  | { kind: "status"; status: ActiveStatus; date: string }
  | { kind: "progress"; page: number | null; time: number | null; date: string }
  | { kind: "finish"; date: string | null }
  | { kind: "reopen"; status: Reopened }
  | { kind: "review" }
  | { kind: "lend" | "return"; contactName: string; date: string }
  | { kind: "pageCount"; pageCount: number }
  /** `count`: how many books, the one named among them. */
  | { kind: "remove"; count: number };

/** A change the server refused, as the "Not sent" list shows it. */
export type RefusedChange = Attempt & {
  id: number;
  book: { id: string; title: string };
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
      };
    case "finish":
      return { kind: "finish", date: change.intent.date };
    case "reopen":
      return { kind: "reopen", status: change.intent.status };
    case "review":
      return { kind: "review" };
    case "lend":
      return {
        kind: "lend",
        contactName: change.refs.contactName,
        date: change.intent.startedOn,
      };
    case "return":
      return {
        kind: "return",
        contactName: change.refs.contactName,
        date: change.intent.endedOn,
      };
    case "pageCount":
      return { kind: "pageCount", pageCount: change.intent.pageCount };
    case "remove":
      return { kind: "remove", count: change.refs.count };
  }
}

const listed = (change: Change): RefusedChange => ({
  ...attemptOf(change),
  id: change.seq,
  book: { id: change.refs.bookId, title: change.refs.title },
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
