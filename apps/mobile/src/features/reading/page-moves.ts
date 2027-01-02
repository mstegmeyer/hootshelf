// The place reached in a book while it is dragged, typed and taken back.
// Without React, whose next render may come too late for a quick finger.

import { actionTimes, digitsOnly, dragged, stepped } from "@hootshelf/core";
import type { Move, Place } from "../../data/move-place.ts";
import { isNextTick, typedPage } from "./page-drag.ts";

/** A screen reader steps from page to page and never lets go of the bar. */
export const lastStepAfter = 900;

/** The book and what its page can do, as last rendered. */
export type Drawn = {
  /** The page, or the time in milliseconds. */
  reached: number;
  inTime: boolean;
  edge: { total: number; grain: number };
  pageCount: number | null;
  barWidth: number;
  beyondText: string;
  /** Null when another entry stays the latest, and then nothing is saved. */
  save(
    to: Place,
    last: Move | null,
  ): { move: Move } | { refused: string } | null;
  /** Returns why the phone refused it, or null. */
  finish(): string | null;
  undo(move: Move): void;
  openSheet(place?: Place): void;
  isStillAt(move: Move): boolean;
  /** Offers to undo the move although the page is no longer in front. */
  tellGone(move: Move, takeBack: () => void): void;
  /** Says that another entry stays the latest, for a page no longer in front. */
  tellNotSaved(place: Place): void;
  tick(): void;
};

export type MovesView = {
  /** Where a finger or a screen reader has moved it, until that is saved. */
  moved: number | null;
  held: boolean;
  typed: string | null;
  lastMove: Move | null;
  problem: string | null;
};

const isChanging = ({ moved, typed }: MovesView) =>
  moved !== null || typed !== null;

/** `drawn` tells it with every render what the page was rendered with. */
export function createMoves(first: Drawn) {
  let now = first;
  let view: MovesView = {
    moved: null,
    held: false,
    typed: null,
    lastMove: null,
    problem: null,
  };
  const listeners = new Set<() => void>();
  let start = { from: 0, tick: 0 };
  let sheetOpens = false;
  let rest: ReturnType<typeof setTimeout> | undefined;
  let offer: ReturnType<typeof setTimeout> | undefined;

  const show = (change: Partial<MovesView>) => {
    const before = view;
    view = { ...view, ...change };
    // Waits while the place is being changed, so that a correction begun in
    // time still takes over the entry it corrects.
    if (
      view.lastMove !== before.lastMove ||
      isChanging(view) !== isChanging(before)
    ) {
      clearTimeout(offer);
      if (view.lastMove && !isChanging(view)) {
        offer = setTimeout(() => show({ lastMove: null }), actionTimes.undo);
      }
    }
    for (const listener of listeners) listener();
  };

  const placeAt = (at: number): Place =>
    now.inTime ? { time: at } : { page: at };
  const shown = () => view.moved ?? now.reached;
  const underFinger = (dx: number) =>
    dragged(start.from, dx / now.barWidth, now.edge);

  const openSheet = (place?: Place) => {
    sheetOpens = true;
    now.openSheet(place);
  };

  const save = (to: Place, isLeaving: boolean) => {
    const saved = now.save(to, view.lastMove);
    if (saved === null) {
      if (!isLeaving) return openSheet(to);
      // Takes the place of the message about the move before.
      show({ lastMove: null });
      now.tellNotSaved(to);
    } else if ("refused" in saved) {
      show({ problem: saved.refused });
    } else {
      show({ lastMove: saved.move });
    }
  };

  const saveTyped = (typed: string, isLeaving: boolean) => {
    const { reached: page, pageCount } = now;
    const asked = typedPage(typed, { page, pageCount });
    if (typeof asked === "object") save(asked, isLeaving);
    if (asked === "last") show({ problem: now.finish() });
    if (asked === "beyond") show({ problem: now.beyondText });
  };

  /** Saves what is typed or stepped to; a finger on the bar still moves it. */
  const settle = (isLeaving = false) => {
    if (view.held || !isChanging(view)) return;
    clearTimeout(rest);
    const { moved, typed } = view;
    show({ moved: null, typed: null });
    if (typed !== null) saveTyped(typed, isLeaving);
    else if (moved !== null && moved !== now.reached) {
      save(placeAt(moved), isLeaving);
    }
  };

  const leave = () => {
    settle(true);
    const { lastMove } = view;
    if (!lastMove) return;
    show({ lastMove: null });
    if (!now.isStillAt(lastMove)) return;
    now.tellGone(lastMove, () => {
      // Pages read since are in the same entry, and would go with it.
      if (now.isStillAt(lastMove)) now.undo(lastMove);
    });
  };

  return {
    view: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    drawn(next: Drawn) {
      const hasMoved = next.reached !== now.reached;
      now = next;
      if (hasMoved && view.problem !== null) show({ problem: null });
    },

    grab() {
      clearTimeout(rest);
      start = { from: shown(), tick: shown() };
      show({ moved: start.from, held: true, typed: null, problem: null });
    },
    /** `dx` is how far the finger is from where it grabbed the bar. */
    drag(dx: number) {
      if (!view.held) return;
      const to = underFinger(dx);
      if (isNextTick(to, start.tick, now.edge.total)) {
        start.tick = to;
        now.tick();
      }
      show({ moved: to });
    },
    letGo(dx: number) {
      if (view.held) show({ moved: underFinger(dx), held: false });
      settle();
    },
    cancel() {
      if (view.held) show({ moved: null, held: false });
    },
    /** Takes a key of `stepped` and returns the new place. */
    step(key: "ArrowLeft" | "ArrowRight") {
      clearTimeout(rest);
      const to = stepped(shown(), key, now.edge) ?? shown();
      show({ moved: to, typed: null, problem: null });
      rest = setTimeout(settle, lastStepAfter);
      return to;
    },

    open() {
      clearTimeout(rest);
      show({ typed: String(shown()), moved: null, problem: null });
    },
    type(text: string) {
      if (view.typed !== null) show({ typed: digitsOnly(text) });
    },
    close() {
      if (view.typed !== null) show({ typed: null });
    },
    settle: () => settle(),

    /** Opens the sheet with what is typed or stepped to, if it is not saved. */
    toSheet() {
      clearTimeout(rest);
      const { moved, typed } = view;
      const to = typed ? Number(typed) : (moved ?? now.reached);
      show({ moved: null, typed: null });
      openSheet(to === now.reached ? undefined : placeAt(to));
    },
    undo() {
      const { lastMove } = view;
      if (!lastMove) return;
      show({ lastMove: null });
      now.undo(lastMove);
    },

    leave,
    /** Returns what to run when another page comes in front of this one. */
    focus() {
      sheetOpens = false;
      return () => {
        if (!sheetOpens) leave();
      };
    },
  };
}
