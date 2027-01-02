// What a run of sync.ts does to the queued changes: take, release and settle
// them, and apply the waiting ones again, with what queue.ts and queue-list.ts
// share with it.

import { and, asc, eq, inArray } from "drizzle-orm";
import { applyChange } from "./apply.ts";
import { asChange, type Change, type Of } from "./queue-types.ts";
import {
  type LocalDb,
  marksHashKey,
  meta,
  queuedChange,
  syncHash,
} from "./schema.ts";

/** The waiting automatic changes of an entry, oldest first. */
export const waitingAutomatic = (db: LocalDb, progressId: string) =>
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
 * Whether a refusal drops the change instead of listing it under "Not sent":
 * automatic progress, a removal an earlier app version queued as building on the
 * change that made the entry, and a wanted book's move, of which nothing is lost
 * but a place beside a book that is no longer there.
 */
function droppedWhenRefused(change: Change, code: string): boolean {
  switch (change.kind) {
    case "progress":
      return change.refs.automatic === true;
    case "removeProgress":
      return code === dependsOnRefused;
    case "wantPlace":
      return true;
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
    case "markPut":
    case "markDelete":
    case "moveCopy":
      return false;
  }
}

/** The code of a change refused because one it builds on was not accepted. */
export const dependsOnRefused = "depends_on_refused";

export const rowOf = (db: LocalDb, seq: number) => {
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
 * error for the "Not sent" list, unless it is one of `droppedWhenRefused`. The
 * next pull brings the tables they touched as the server has them.
 */
export function takeOut(
  tx: LocalDb,
  change: Change,
  error?: { code: string; message: string },
) {
  const pending = [{ change, error }];
  for (let item = pending.shift(); item; item = pending.shift()) {
    const { change: next, error: refusal } = item;
    tx.delete(syncHash).where(inArray(syncHash.tableName, next.tables)).run();
    // The bookmarks have their own hash; forgetting it fetches them again.
    if (next.kind === "markPut" || next.kind === "markDelete") {
      tx.delete(meta).where(eq(meta.key, marksHashKey)).run();
    }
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

export const waiting = (db: LocalDb) =>
  db
    .select()
    .from(queuedChange)
    .where(eq(queuedChange.state, "waiting"))
    .orderBy(asc(queuedChange.seq))
    .all()
    .map(asChange);

/**
 * Applies every waiting change again, in order, on top of a pull; with `kinds`,
 * on top of what was fetched for those.
 */
export function reapplyWaiting(db: LocalDb, kinds?: Change["kind"][]) {
  for (const change of waiting(db)) {
    if (!kinds || kinds.includes(change.kind)) applyChange(db, change);
  }
}

/**
 * The same where the copy still has the order of wanted books that the waiting
 * moves led to: made again on top of it, they could lead to another one.
 */
export function reapplyKeepingOrder(db: LocalDb) {
  for (const change of waiting(db)) {
    if (change.kind !== "wantPlace") applyChange(db, change);
  }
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
