import type { ReadingItem } from "../../data/reading.ts";
import type { WantedPlace } from "../../data/wanted-places.ts";
import { heldBook } from "../books/removal.ts";
import type { useHeld } from "../sync/held.ts";
import type { useIsCleared } from "./clear-status.ts";

/**
 * The books on the list without those that are cleared and can still be
 * brought back. The phone's copy and the server have these until then: a move
 * goes past them, and must not name one, or the server would refuse it once
 * the book is gone.
 */
export const stillWanted = <T extends Pick<ReadingItem, "id">>(
  items: readonly T[],
  isCleared: ReturnType<typeof useIsCleared>,
): T[] => items.filter(({ id }) => !isCleared({ id, status: "want" }));

/**
 * Where a wanted book is, also while its removal from the library can still be
 * undone: it stays on the list, but only a borrowed one is still at hand.
 */
export const placeNow = (
  bookId: string,
  place: WantedPlace,
  has: ReturnType<typeof useHeld>["has"],
): WantedPlace =>
  place.kind !== "borrowed" && has(heldBook(bookId))
    ? { kind: "outside" }
    : place;
