// The queued changes as the interface lists them: what waits to be sent and
// the "Not sent" list, with what the person can do there.

import type { ReadFormat } from "@hootshelf/core";
import { and, asc, count, eq, gt, lte, min, or } from "drizzle-orm";
import { rowOf, takeOut, waiting } from "./queue-send.ts";
import {
  type ActiveStatus,
  asChange,
  type Change,
  type Reopened,
} from "./queue-types.ts";
import { type LocalDb, queuedChange, syncHash } from "./schema.ts";
import { dataChanged } from "./version.ts";

/** How often in a row the server may fail on a change before it counts as stuck. */
export const stuckAfter = 3;

/**
 * The changes made up to the moment `until`, and those later than `now`: the
 * clock has been set back since, and nobody knows how long they wait.
 */
const madeUntil = (until: number, now: number) =>
  or(lte(queuedChange.queuedAt, until), gt(queuedChange.queuedAt, now));

/**
 * How many changes wait to be sent; with `until` and `now` only those
 * `madeUntil` that moment.
 */
export function waitingCount(
  db: LocalDb,
  until = Number.MAX_SAFE_INTEGER,
  now = Number.MAX_SAFE_INTEGER,
) {
  return (
    db
      .select({ n: count() })
      .from(queuedChange)
      .where(and(eq(queuedChange.state, "waiting"), madeUntil(until, now)))
      .get()?.n ?? 0
  );
}

/** Whether a change of the book waits to be sent. */
export const isBookWaiting = (db: LocalDb, bookId: string) =>
  waiting(db).some(({ refs }) => "bookId" in refs && refs.bookId === bookId);

/** When the first change after the moment `since` was made, up to `now`. */
export function queuedNext(
  db: LocalDb,
  since: number,
  now: number,
): number | null {
  return (
    db
      .select({ at: min(queuedChange.queuedAt) })
      .from(queuedChange)
      .where(
        and(gt(queuedChange.queuedAt, since), lte(queuedChange.queuedAt, now)),
      )
      .get()?.at ?? null
  );
}

/**
 * The read-throughs, progress entries, loans and copies whose rows in the copy the
 * server has not confirmed: changes still waiting to be sent create or change
 * them, or a refused change did and no pull has brought the server's rows
 * since. A read-through counts when progress waits to be added to it. Only
 * changes `madeUntil` the moment count.
 */
export function waitingIds(
  db: LocalDb,
  until = Number.MAX_SAFE_INTEGER,
  now = Number.MAX_SAFE_INTEGER,
) {
  const ids = {
    readings: new Set<string>(),
    progress: new Set<string>(),
    loans: new Set<string>(),
    copies: new Set<string>(),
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
    .where(madeUntil(until, now))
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
      case "markPut":
      case "markDelete":
      // What is known of the book itself is unchanged.
      case "wantPlace":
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
      case "moveCopy":
        ids.copies.add(change.refs.copyId);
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
  | {
      kind: "review";
      rating: number | null;
      note: string | null;
      /** Null cleared it; left out by a change that does not touch it. */
      format?: ReadFormat | null;
    }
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
    }
  | {
      kind: "markPut" | "markDelete";
      page: number | null;
      time: number | null;
      note: string | null;
      /** A highlight's; null for a bookmark. */
      passage: string | null;
    }
  | { kind: "moveCopy"; place: string[] | null }
  | { kind: "wantPlace" };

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
        ...(change.intent.format !== undefined && {
          format: change.intent.format,
        }),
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
    case "markPut":
    case "markDelete":
      return {
        kind: change.kind,
        page: change.refs.page,
        time: change.refs.time,
        note: change.refs.note,
        passage: change.refs.passage ?? null,
      };
    case "moveCopy":
      return { kind: "moveCopy", place: change.refs.place };
    case "wantPlace":
      return { kind: "wantPlace" };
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
    // Sent while the question was open, its number can be a newer change's.
    if (change.failures < stuckAfter) return;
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
