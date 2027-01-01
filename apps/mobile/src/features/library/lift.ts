/** The shelf under a finger, by how high each shows in the window. */
export function targetAt(
  point: { x: number; y: number },
  shelves: { locationId: string; top: number; height: number }[],
  /** How far across the window the list reaches. */
  list: { left: number; width: number },
): string | null {
  if (point.x < list.left || point.x >= list.left + list.width) return null;
  const under = shelves.find(
    ({ top, height }) => point.y >= top && point.y < top + height,
  );
  return under?.locationId ?? null;
}

/**
 * The offset a page goes on to by `step`, no further than to where it rests or
 * to its end, and never back from beyond either.
 */
export function scrolledTo(
  offset: number,
  step: number,
  { rest, most }: { rest: number; most: number },
): number {
  return step < 0
    ? Math.max(offset + step, Math.min(offset, rest))
    : Math.min(offset + step, Math.max(offset, most));
}

/** Whether a held copy is still on the shelf it was lifted from. */
export const stillStands = (
  rooms: readonly {
    shelves: readonly {
      locationId: string;
      copies: readonly { copyId: string }[];
    }[];
  }[],
  { copy, from }: { copy: { copyId: string }; from: string },
) =>
  rooms.some(({ shelves }) =>
    shelves.some(
      ({ locationId, copies }) =>
        locationId === from &&
        copies.some(({ copyId }) => copyId === copy.copyId),
    ),
  );

/**
 * What a finger that ends does to the spine in the air, null for nothing. The
 * touched spine's events tell of a touch that never moved only: they stop once
 * the list has dropped its row, while the page's responder hears on.
 */
export function lettingGo<Id>(
  held: { id: Id; moving: boolean; from: string; target: string | null },
  ended: readonly Id[],
  by: "touch" | "responder",
): "ask" | "drop" | "back" | null {
  if (!ended.includes(held.id)) return null;
  if (!held.moving) return "ask";
  if (by === "touch") return null;
  return held.target !== null && held.target !== held.from ? "drop" : "back";
}
