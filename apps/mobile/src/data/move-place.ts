// Moving the place reached in a book, by dragging it or typing it where it
// stands, and taking the last move back.

import { latestOf, outrankedBy, type Reached } from "@hootshelf/core";
import { type Actor, logProgress, removeProgress } from "./queue.ts";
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
  /** Where the move before it had led, whose entry it took over. */
  replaced: Place | null;
};

const asReached = (place: Place): Reached => ({
  page: null,
  time: null,
  ...place,
});

export function isAt(reached: Reached, place: Place): boolean {
  const { page, time } = asReached(place);
  return reached.page === page && reached.time === time;
}

/**
 * Logs `to` for `date`. While the book still is where the `last` move of that
 * day led, this one takes over its entry: whoever goes too far and back a
 * little has read to one place that day, and the entry too far on would
 * outrank the right one. Null when another entry stays the latest, and then
 * nothing is saved.
 */
export function movePlace(
  db: LocalDb,
  actor: Actor,
  input: { bookId: string; date: string; to: Place; last: Move | null },
): Move | null {
  const { bookId, date, to, last } = input;
  return db.transaction((tx) => {
    const current = getMyReading(tx, actor.userId, bookId)?.current;
    const entries = current?.entries ?? [];
    const before =
      last?.date === date && current && isAt(current, last.to) ? last : null;
    const taken = entries.find((entry) => entry.id === before?.entryId);
    const others = entries.filter((entry) => entry !== taken);
    const totals = findBook(tx, bookId) ?? { pageCount: null, duration: null };
    if (outrankedBy(others, { date, ...asReached(to) }, totals)) return null;

    const latest = latestOf(others, totals);
    const entryId =
      latest && isAt(latest, to)
        ? null
        : logProgress(tx, actor, { bookId, date, ...to });
    if (taken) removeProgress(tx, actor, { bookId, progressId: taken.id });
    return { to, date, entryId, replaced: (taken && before?.to) ?? null };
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
    if (move.replaced) {
      logProgress(tx, actor, { bookId, date: move.date, ...move.replaced });
    }
    if (move.entryId) {
      removeProgress(tx, actor, { bookId, progressId: move.entryId });
    }
  });
}
