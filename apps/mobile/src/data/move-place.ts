// Moving the place reached in a book, by dragging it or typing it where it
// stands, and taking the last move back.

import { latestOf, type Reached, replacedBy } from "@hootshelf/core";
import {
  type Actor,
  logProgress,
  type ProgressInput,
  removeProgress,
} from "./queue.ts";
import { findBook } from "./queue-lookups.ts";
import { getMyReading } from "./reading.ts";
import type { LocalDb } from "./schema.ts";

/** A page, or a time in the audiobook in milliseconds. */
export type Place = { page: number } | { time: number };

/** A saved move, with what taking it back needs. */
export type Move = {
  to: Place;
  /** The day it was logged for, which may be over when it is taken back. */
  date: string;
  /** The entry it logged; null when it led back to a place logged before. */
  entryId: string | null;
  /** The places of that day it took over, which taking it back logs again. */
  replaced: Place[];
};

const asReached = (place: Place): Reached => ({
  page: null,
  time: null,
  ...place,
});

const placeOf = ({ page, time }: Reached): Place =>
  time === null ? { page: page ?? 0 } : { time };

export function isAt(reached: Reached, place: Place): boolean {
  const { page, time } = asReached(place);
  return reached.page === page && reached.time === time;
}

/**
 * Logs a place by hand. The entries of that day that are further on go, as one
 * of them would stay the place reached.
 */
export function logPlace(db: LocalDb, actor: Actor, input: ProgressInput) {
  const { bookId, date } = input;
  db.transaction((tx) => {
    const entries = getMyReading(tx, actor.userId, bookId)?.current?.entries;
    logProgress(tx, actor, input);
    const totals = findBook(tx, bookId) ?? { pageCount: null, duration: null };
    const to = "time" in input ? { time: input.time } : { page: input.page };
    const entry = { date, ...asReached(to) };
    for (const { id } of replacedBy(entries ?? [], entry, totals)) {
      removeProgress(tx, actor, { bookId, progressId: id });
    }
  });
}

/**
 * Logs `to` for `date` in place of the entries of that day that are further
 * on. While the book still is where the `last` move of that day led, this one
 * takes over its entry too: trying out a place leaves one entry.
 */
export function movePlace(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; date: string; to: Place; last: Move | null },
): Move {
  const { bookId, date, to, last } = input;
  return db.transaction((tx) => {
    const current = getMyReading(tx, actor.userId, bookId)?.current;
    const entries = current?.entries ?? [];
    const before =
      last?.date === date && current && isAt(current, last.to) ? last : null;
    const totals = findBook(tx, bookId) ?? { pageCount: null, duration: null };
    const further = replacedBy(entries, { date, ...asReached(to) }, totals);
    const taken = entries.filter(
      (entry) => entry.id === before?.entryId || further.includes(entry),
    );
    const latest = latestOf(
      entries.filter((entry) => !taken.includes(entry)),
      totals,
    );
    const entryId =
      latest && isAt(latest, to)
        ? null
        : logProgress(tx, actor, { bookId, date, ...to });
    for (const { id } of taken) {
      removeProgress(tx, actor, { bookId, progressId: id });
    }
    return { to, date, entryId, replaced: taken.map(placeOf) };
  });
}

/** Puts the book back to where it was before the move. */
export function undoMove(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; move: Move },
) {
  const { bookId, move } = input;
  db.transaction((tx) => {
    for (const place of move.replaced) {
      logProgress(tx, actor, { bookId, date: move.date, ...place });
    }
    if (move.entryId) {
      removeProgress(tx, actor, { bookId, progressId: move.entryId });
    }
  });
}
