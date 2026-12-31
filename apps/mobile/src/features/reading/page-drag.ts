import { finishesBook } from "@hootshelf/core";

const dragDistance = 7;

/** Whether the bar takes a touch, rather than the list around it or a button. */
export const isSidewaysDrag = ({ dx, dy }: { dx: number; dy: number }) =>
  Math.abs(dx) >= dragDistance && Math.abs(dx) > Math.abs(dy);

/**
 * Whether the hand should feel the bar again. Counted from where it last did,
 * so that a finger trembling on one spot does not make it buzz.
 */
export const isNextTick = (place: number, lastTick: number, total: number) =>
  Math.abs(place - lastTick) >= total / 40;

/** What a page typed where the reached one stands asks for. */
export function typedPage(
  typed: string,
  book: { page: number | null; pageCount: number | null },
): { page: number } | "unchanged" | "last" | "beyond" {
  const page = Number(typed);
  if (typed === "" || page === book.page) return "unchanged";
  if (finishesBook(page, book.pageCount)) return "last";
  if (book.pageCount && page > book.pageCount) return "beyond";
  return { page };
}
