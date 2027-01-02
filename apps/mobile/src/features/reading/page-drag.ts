import { finishesBook } from "@hootshelf/core";

/** The same as in `modules/touch-hold`, where iOS decides it for its own gestures. */
const dragDistance = 7;

/**
 * Whether the bar takes a touch, rather than the list around it or a button.
 * That is decided once for each touch, as iOS does: a finger that has begun to
 * scroll the list must not take the bar along when it goes sideways later.
 */
export function createTouchSense() {
  let isSideways = null as boolean | null;
  return {
    /** A finger has touched the bar, and may go either way. */
    land() {
      isSideways = null;
    },
    isSideways(moved: { dx: number; dy: number }) {
      const across = Math.abs(moved.dx);
      const along = Math.abs(moved.dy);
      if (Math.max(across, along) >= dragDistance) {
        isSideways ??= across > along;
      }
      return isSideways === true;
    },
  };
}

/**
 * Whether the hand should feel the bar again. Counted from where it last did,
 * so that a finger trembling on one spot does not make it buzz.
 */
export const isNextTick = (place: number, lastTick: number, total: number) =>
  Math.abs(place - lastTick) >= total / 40;

/** What a page typed where the reached one stands asks for. */
export function typedPage(
  typed: string,
  book: { page: number; pageCount: number | null },
): { page: number } | "unchanged" | "last" | "beyond" {
  const page = Number(typed);
  if (typed === "" || page === book.page) return "unchanged";
  if (finishesBook(page, book.pageCount)) return "last";
  if (book.pageCount && page > book.pageCount) return "beyond";
  return { page };
}
