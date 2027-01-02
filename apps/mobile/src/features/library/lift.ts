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

/**
 * Where the page goes on to after a drag that may have left a large title half
 * folded, or null where it can stay. How high the folded bar is cannot be
 * known, only that it reaches below the status bar: short of that, back to rest.
 */
export function settleAt(
  { began, offset }: { began: number; offset: number },
  { rest, statusBar }: { rest: number; statusBar: number },
): number | null {
  return offset !== began && offset > rest && offset < -statusBar ? rest : null;
}

/**
 * In an iPhone Duo's side bar layout a large title folds only as iOS itself
 * scrolls. The way to glide, as far as the title is high, after a drag that
 * left it standing over the page, or null.
 */
export function glideAt(
  { began, offset }: { began: number; offset: number },
  { rest, most }: { rest: number; most: number },
): { from: number; to: number } | null {
  if (began > rest || offset <= rest) return null;
  const to = Math.min(offset - rest, most);
  return { from: to + rest, to };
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

/** What is heard of the touches on the page, and of the lifted spine's row. */
export type Heard =
  | "touchStart"
  | "touchEnd"
  | "touchCancel"
  | "responderEnd"
  | "responderRelease"
  | "responderTerminate"
  | "rowGone";

/**
 * What an event does to the spine in the air, null for nothing. Once it moves,
 * the page is the responder and hears of every finger, also after the spine's
 * row has gone. `responderEnd` comes for a cancelled touch too, so it only
 * notes that the finger has gone ("letGo"). The release that drops comes once
 * no finger is left, and never after a cancel.
 */
export function heldAfter<Id>(
  held: {
    id: Id;
    moving: boolean;
    letGo: boolean;
    from: string;
    target: string | null;
  },
  heard: Heard,
  /** The fingers the event is about, and those on the glass after it. */
  { changed, touches }: { changed: readonly Id[]; touches: readonly Id[] },
): "ask" | "drop" | "back" | "letGo" | null {
  switch (heard) {
    case "touchStart":
      // Only new fingers: the end of the one that held it was never heard.
      return changed.length === touches.length ? "back" : null;
    case "touchEnd":
      return !held.moving && changed.includes(held.id) ? "ask" : null;
    case "responderEnd":
      return changed.includes(held.id) ? "letGo" : null;
    case "responderRelease":
      return held.letGo && held.target !== null && held.target !== held.from
        ? "drop"
        : "back";
    case "rowGone":
      // Nobody hears the end of a touch whose view is gone.
      return held.moving ? null : "back";
    case "touchCancel":
    case "responderTerminate":
      return "back";
  }
}
