// Changes the user can make offline. Each is applied to the local copy at
// once and kept as the API request that makes it on the server. The local
// effect follows the rules of apps/server/src/features/reading/service.ts and
// features/loans/service.ts with the same ids, so once the server accepted a
// change, the next pull brings the rows the phone already shows.

import { and, asc, count, desc, eq, gte, isNull, or } from "drizzle-orm";
import type { InferRequestType } from "hono/client";
import type { createApi } from "./api.ts";
import { dayEntry, raisesProgress } from "./auto-progress.ts";
import { fold } from "./fold.ts";
import {
  book,
  bookFile,
  type ChangeKind,
  contact,
  copy,
  type LocalDb,
  loan,
  queuedChange,
  reading,
  readingProgress,
} from "./schema.ts";
import { latestEntry, maxDuration } from "./share.ts";
import { dataChanged } from "./version.ts";

type Api = ReturnType<typeof createApi>;
type ReadingBook = Api["reading"]["books"][":bookId"];
type ApiBodies = {
  status: InferRequestType<ReadingBook["$put"]>["json"];
  progress: InferRequestType<ReadingBook["progress"]["$post"]>["json"];
  finish: InferRequestType<ReadingBook["finish"]["$post"]>["json"];
  lend: InferRequestType<Api["loans"]["lent"]["$post"]>["json"];
  return: InferRequestType<Api["loans"][":id"]["return"]["$post"]>["json"];
};

type ReadingStatus = (typeof reading.$inferSelect)["status"];
export type ActiveStatus = Exclude<ReadingStatus, "read">;
type Seen = { id: string; status: ReadingStatus } | null;
type ContactInput = { id: string } | { name: string };

// The API makes everything a replay needs optional; the queue always sends
// it. Intersecting with the API's types still checks every body against them.
type Bodies = {
  status: {
    status: ActiveStatus;
    date: string;
    id: string;
    ifCurrent: Seen;
  } & ApiBodies["status"];
  progress: {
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
    date: string | null;
    pageCount?: number;
    id: string;
    ifCurrent: Seen;
  } & ApiBodies["finish"];
  lend: {
    copyId: string;
    contact: ContactInput;
    startedOn: string;
    note: string | null;
    id: string;
  } & ApiBodies["lend"];
  return: { endedOn: string } & ApiBodies["return"];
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
  /**
   * `contactId` names a person the server finds or makes by name, on the
   * phone only, until the next pull brings the server's.
   */
  lend: About & { loanId: string; contactName: string; contactId?: string };
  return: About & { loanId: string; contactName: string };
};

type NewChange = {
  [K in ChangeKind]: {
    kind: K;
    method: "PUT" | "POST";
    path: string;
    body: Bodies[K];
    tables: (typeof queuedChange.$inferSelect)["tables"];
    refs: Refs[K];
  };
}[ChangeKind];

type Change = Omit<typeof queuedChange.$inferSelect, "kind" | "body" | "refs"> &
  NewChange;

const asChange = (row: typeof queuedChange.$inferSelect) => row as Change;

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

const readingPath = (bookId: string) =>
  `/reading/books/${encodeURIComponent(bookId)}`;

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

/** Stores the change, applies it and tells subscribers, all or nothing. */
function enqueue<C extends NewChange>(
  db: LocalDb,
  actor: Actor,
  prepare: (tx: LocalDb) => C,
): C {
  const change = db.transaction((tx) => {
    const prepared = prepare(tx);
    const row = tx
      .insert(queuedChange)
      .values({
        ...prepared,
        userId: actor.userId,
        state: "waiting",
        queuedAt: Date.now(),
        attempts: 0,
      })
      .returning()
      .get();
    applyChange(tx, asChange(row));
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
    return {
      kind: "status",
      method: "PUT",
      path: readingPath(found.id),
      body: {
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
    };
  }).refs.readingId;
}

/**
 * Records the page or the time reached in the book the user is reading.
 * `pageCount` and `duration` are saved on a book that has none. Returns the
 * entry's id.
 */
export function logProgress(
  db: LocalDb,
  actor: Actor,
  input: {
    bookId: string;
    date: string;
    pageCount?: number;
    duration?: number;
  } & ({ page: number } | { time: number }),
) {
  const page = "page" in input ? input.page : undefined;
  const time = "time" in input ? input.time : undefined;
  check(
    isDay(input.date) &&
      (page === undefined || isPage(page, 0)) &&
      (time === undefined || isTime(time)) &&
      (input.pageCount === undefined || isPage(input.pageCount, 1)) &&
      (input.duration === undefined || isLength(input.duration)),
  );
  return enqueue(db, actor, (tx) => {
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
      method: "POST",
      path: `${readingPath(found.id)}/progress`,
      body: {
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
    };
  }).refs.progressId;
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

/** Queues an automatic entry, or rewrites the waiting one of the same entry, unless a run already took it (it raised `attempts` before sending); applies it to the local copy and returns its id. */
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
  const waitingEntry = tx
    .select()
    .from(queuedChange)
    .where(
      and(
        eq(queuedChange.state, "waiting"),
        eq(queuedChange.kind, "progress"),
        eq(queuedChange.attempts, 0),
      ),
    )
    .all()
    .map(asChange)
    .find(
      (change) =>
        change.kind === "progress" &&
        change.refs.automatic &&
        change.refs.progressId === id,
    );
  const row = waitingEntry
    ? tx
        .update(queuedChange)
        .set({ body: { ...waitingEntry.body, ...reached } })
        .where(eq(queuedChange.seq, waitingEntry.seq))
        .returning()
        .get()
    : tx
        .insert(queuedChange)
        .values({
          kind: "progress",
          method: "POST",
          path: `${readingPath(bookId)}/progress`,
          body: {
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
          userId: actor.userId,
          state: "waiting",
          queuedAt: Date.now(),
          attempts: 0,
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
    const added = found.pageCount === null ? input.pageCount : undefined;
    const id = actor.newId();
    return {
      kind: "finish",
      method: "POST",
      path: `${readingPath(found.id)}/finish`,
      body: {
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
    };
  }).refs.readingId;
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
    return {
      kind: "lend",
      method: "POST",
      path: "/loans/lent",
      body: {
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
      method: "POST",
      path: `/loans/${encodeURIComponent(input.loanId)}/return`,
      body: { endedOn: input.endedOn },
      tables: ["loan"],
      refs: {
        bookId: found.bookId,
        title: found.title,
        loanId: input.loanId,
        contactName: found.contactName,
      },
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
  { body, refs, userId, queuedAt }: Of<"status">,
) {
  if (!findBook(db, refs.bookId) || readingOwner(db, body.id)) return;
  const current = currentReading(db, userId, refs.bookId);
  if (
    body.ifCurrent &&
    current?.id === body.ifCurrent.id &&
    current.status === body.status
  ) {
    return;
  }
  if (!isSeen(current, body.ifCurrent)) return;
  if (
    !current ||
    current.status === "read" ||
    (current.status === "abandoned" && body.status === "want")
  ) {
    if (current?.status === "read" && body.status === "abandoned") return;
    db.insert(reading)
      .values({
        id: body.id,
        userId,
        bookId: refs.bookId,
        status: body.status,
        startedOn: body.status === "reading" ? body.date : null,
        endedOn: body.status === "abandoned" ? body.date : null,
        createdAt: Math.max(queuedAt, (current?.createdAt ?? 0) + 1),
      })
      .run();
  } else if (current.status !== body.status) {
    db.update(reading)
      .set({
        status: body.status,
        startedOn:
          body.status === "reading"
            ? (current.startedOn ?? body.date)
            : current.startedOn,
        endedOn: body.status === "abandoned" ? body.date : null,
      })
      .where(eq(reading.id, current.id))
      .run();
  }
}

function applyProgress(db: LocalDb, change: Of<"progress">) {
  const { body, refs, userId } = change;
  const found = findBook(db, refs.bookId);
  if (!found) return;
  const recorded = db
    .select({
      readingId: readingProgress.readingId,
      date: readingProgress.date,
      page: readingProgress.page,
    })
    .from(readingProgress)
    .where(eq(readingProgress.id, body.id))
    .get();
  if (body.automatic)
    return applyAutomaticProgress(db, found, recorded, change);
  if (recorded) return;
  const owner = readingOwner(db, body.readingId);
  if (owner?.userId !== userId || owner.bookId !== refs.bookId) return;
  if (isInvalidEntry(body, totalsFor(found, body))) return;
  completePageCount(db, found, body.pageCount);
  completeDuration(db, found, body.duration);
  db.insert(readingProgress)
    .values({
      id: body.id,
      readingId: body.readingId,
      date: body.date,
      page: body.page ?? null,
      time: body.time ?? null,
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
  { body, refs, userId }: Of<"progress">,
) {
  const readingId = recorded?.readingId ?? body.readingId;
  const owner = readingOwner(db, readingId);
  if (owner?.userId !== userId || owner.bookId !== refs.bookId) return;
  const totals = totalsFor(found, body);
  if (isInvalidEntry(body, totals)) return;
  if (recorded && (recorded.page !== null) !== (body.page !== undefined)) {
    return;
  }
  const date = recorded?.date ?? body.date;
  const entry = { page: body.page ?? null, time: body.time ?? null };
  if (!raisesProgress(progressOf(db, readingId), { date, ...entry }, totals)) {
    return;
  }
  completePageCount(db, found, body.pageCount);
  completeDuration(db, found, body.duration);
  if (recorded) {
    db.update(readingProgress)
      .set(entry)
      .where(eq(readingProgress.id, body.id))
      .run();
  } else {
    db.insert(readingProgress)
      .values({ id: body.id, readingId, date, ...entry })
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

function applyFinish(
  db: LocalDb,
  { body, refs, userId, queuedAt }: Of<"finish">,
) {
  const found = findBook(db, refs.bookId);
  if (!found || readingOwner(db, body.id)) return;
  const current = currentReading(db, userId, refs.bookId);
  const seen = body.ifCurrent;
  if (
    seen &&
    current?.id === seen.id &&
    current.status === "read" &&
    current.endedOn === body.date
  ) {
    return;
  }
  if (!isSeen(current, seen)) return;
  const pageCount = completePageCount(db, found, body.pageCount);
  const { duration } = found;
  const readingId = current?.id ?? body.id;
  if (!current) {
    db.insert(reading)
      .values({
        id: body.id,
        userId,
        bookId: refs.bookId,
        status: "read",
        startedOn: null,
        endedOn: body.date,
        createdAt: queuedAt,
      })
      .run();
  } else {
    // The final entry follows the finish date when that changes.
    if (
      current.status === "read" &&
      current.endedOn &&
      (pageCount || duration)
    ) {
      db.delete(readingProgress)
        .where(
          and(
            eq(readingProgress.readingId, readingId),
            eq(readingProgress.date, current.endedOn),
            or(
              pageCount ? gte(readingProgress.page, pageCount) : undefined,
              duration ? gte(readingProgress.time, duration) : undefined,
            ),
          ),
        )
        .run();
    }
    db.update(reading)
      .set({ status: "read", endedOn: body.date })
      .where(eq(reading.id, readingId))
      .run();
  }
  if (!body.date) return;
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
        date: body.date,
        [unit === "time" ? "time" : "page"]: total,
      })
      .run();
  }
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

function applyLend(db: LocalDb, { body, refs }: Of<"lend">) {
  const existing = db
    .select({ id: loan.id })
    .from(loan)
    .where(eq(loan.id, body.id))
    .get();
  if (existing) return;
  const found = db
    .select({ bookId: copy.bookId })
    .from(copy)
    .where(eq(copy.id, body.copyId))
    .get();
  if (!found || activeLoan(db, body.copyId)) return;
  const contactId = lendContact(db, body.contact, refs.contactId);
  if (!contactId) return;
  db.insert(loan)
    .values({
      id: body.id,
      direction: "lent",
      bookId: found.bookId,
      copyId: body.copyId,
      contactId,
      startedOn: body.startedOn,
      endedOn: null,
      note: body.note,
    })
    .run();
}

function applyReturn(db: LocalDb, { body, refs }: Of<"return">) {
  const found = db
    .select({ startedOn: loan.startedOn, endedOn: loan.endedOn })
    .from(loan)
    .where(eq(loan.id, refs.loanId))
    .get();
  if (!found || found.endedOn !== null || body.endedOn < found.startedOn) {
    return;
  }
  db.update(loan)
    .set({ endedOn: body.endedOn })
    .where(eq(loan.id, refs.loanId))
    .run();
}

function applyChange(db: LocalDb, change: Change) {
  switch (change.kind) {
    case "status":
      return applyStatus(db, change);
    case "progress":
      return applyProgress(db, change);
    case "finish":
      return applyFinish(db, change);
    case "lend":
      return applyLend(db, change);
    case "return":
      return applyReturn(db, change);
  }
}

/** Whether a refusal drops the change instead of listing it under "Not sent": automatic progress. */
export function droppedWhenRefused(change: typeof queuedChange.$inferSelect) {
  const { kind, refs } = asChange(change);
  return kind === "progress" && refs.automatic === true;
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
 * The read-throughs, progress entries and loans that changes still waiting
 * to be sent create or change. A read-through counts when progress waits to
 * be added to it.
 */
export function waitingIds(db: LocalDb) {
  const ids = {
    readings: new Set<string>(),
    progress: new Set<string>(),
    loans: new Set<string>(),
  };
  for (const { kind, refs } of waiting(db)) {
    if (kind === "lend" || kind === "return") {
      ids.loans.add(refs.loanId);
      continue;
    }
    ids.readings.add(refs.readingId);
    if (kind !== "status") ids.progress.add(refs.progressId);
  }
  return ids;
}

type Attempt =
  | { kind: "status"; status: ActiveStatus; date: string }
  | { kind: "progress"; page: number | null; time: number | null; date: string }
  | { kind: "finish"; date: string | null }
  | { kind: "lend" | "return"; contactName: string; date: string };

/** A change the server refused, as the "Not sent" list shows it. */
export type RefusedChange = Attempt & {
  id: number;
  book: { id: string; title: string };
  /** When the user made the change, in milliseconds. */
  queuedAt: number;
  error: { code: string; message: string };
};

function attemptOf(change: Change): Attempt {
  switch (change.kind) {
    case "status":
      return {
        kind: "status",
        status: change.body.status,
        date: change.body.date,
      };
    case "progress":
      return {
        kind: "progress",
        page: change.body.page ?? null,
        time: change.body.time ?? null,
        date: change.body.date,
      };
    case "finish":
      return { kind: "finish", date: change.body.date };
    case "lend":
      return {
        kind: "lend",
        contactName: change.refs.contactName,
        date: change.body.startedOn,
      };
    case "return":
      return {
        kind: "return",
        contactName: change.refs.contactName,
        date: change.body.endedOn,
      };
  }
}

/** The changes the server refused, oldest first. */
export function listRefused(db: LocalDb): RefusedChange[] {
  return db
    .select()
    .from(queuedChange)
    .where(eq(queuedChange.state, "refused"))
    .orderBy(asc(queuedChange.seq))
    .all()
    .map((row) => {
      const change = asChange(row);
      return {
        ...attemptOf(change),
        id: change.seq,
        book: { id: change.refs.bookId, title: change.refs.title },
        queuedAt: change.queuedAt,
        error: { code: row.errorCode ?? "", message: row.errorMessage ?? "" },
      };
    });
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
