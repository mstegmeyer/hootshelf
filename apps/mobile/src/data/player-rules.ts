export const skipBack = 15_000;
export const skipForward = 30_000;

/** What `savePosition` stores for a time on the book's line. */
export function placeOf(time: number, duration: number) {
  const fraction = duration > 0 ? Math.min(Math.max(time / duration, 0), 1) : 0;
  return { locator: String(Math.max(0, Math.round(time))), fraction };
}

/** The time a stored place holds; an e-book's locator is not one. */
export function timeOfPlace(position: { locator: string } | null) {
  if (!position || !/^\d+$/.test(position.locator)) return null;
  return Number(position.locator);
}

export type PlayerSessionAction = "pause" | "none";

/**
 * What the audiobook player does when the session changes: pause while the
 * phone has no token so no audio plays on the connect screen, keeping the
 * player and its place for the same person to sign in again. Signing out or
 * switching person resets the player separately before the copy is emptied.
 */
export function playerActionOnSession(
  session: { token: string | null },
  player: { playing: boolean } | null,
): PlayerSessionAction {
  return session.token === null && player?.playing ? "pause" : "none";
}
