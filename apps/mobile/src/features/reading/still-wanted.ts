import type { ReadingItem } from "../../data/reading.ts";
import { heldBook } from "../books/removal.ts";
import type { useHeld } from "../sync/held.ts";
import type { useIsCleared } from "./clear-status.ts";

/**
 * The books on the list without those that are cleared or removed and can
 * still be brought back. The phone's copy and the server have these until
 * then: a move goes past them, and must not name one, or the server would
 * refuse it once the book is gone.
 */
export function stillWanted<
  T extends Pick<ReadingItem, "id" | "borrowedFrom"> & { book: { id: string } },
>(
  items: readonly T[],
  reach: "within" | "wishlist",
  {
    isCleared,
    has,
  }: {
    isCleared: ReturnType<typeof useIsCleared>;
    has: ReturnType<typeof useHeld>["has"];
  },
): T[] {
  // Gone from the library, a book is within reach only if it is borrowed.
  const isLeavingReach = ({ book, borrowedFrom }: T) =>
    reach === "within" && !borrowedFrom && has(heldBook(book.id));
  return items.filter(
    (item) =>
      !isCleared({ id: item.id, status: "want" }) && !isLeavingReach(item),
  );
}
