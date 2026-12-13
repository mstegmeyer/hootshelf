/** The body of the place saved for an audiobook, `time` in milliseconds on the book's line. */
export function placeBody(time: number, duration: number, now: number) {
  return {
    locator: String(Math.round(time)),
    fraction: duration > 0 ? Math.min(1, time / duration) : 0,
    reachedAt: now,
  };
}

export const entryKey = (bookId: string, date: string) =>
  `player.entry.${bookId}.${date}`;

export const lookingKey = (bookId: string) => `player.looking.${bookId}`;

/** The read-through and its status as remembered with "Just looking". */
export const lookingState = (current: { id: string; status: string } | null) =>
  current ? `${current.id}:${current.status}` : "none";

/** "Just looking" holds until the read-through or its status changes. */
export const stillLooking = (
  stored: string | null,
  current: { id: string; status: string } | null,
) => stored !== null && stored === lookingState(current);
