import type {
  PlayerBook as StoredBook,
  OpenPlayer as StoredPlayer,
} from "@hootshelf/core";

/** What the player has open, kept so that it comes back after a reload. */
export const openKey = "player.open";

export type PlayerBook = StoredBook<"coverUrl">;

export type OpenPlayer = StoredPlayer<"coverUrl">;

/** The body of the place saved for an audiobook, `time` in milliseconds on the book's line. */
export function placeBody(time: number, duration: number, now: number) {
  return {
    locator: String(Math.round(time)),
    fraction: duration > 0 ? Math.min(1, time / duration) : 0,
    reachedAt: now,
  };
}

/** The stored place a player stands for: opened at, or reached and sent since. */
export type OwnPlace = {
  time: number | null;
  reachedAt: number;
  /** Whether the server has answered. */
  sent: boolean;
  /** Of the newest stored place this player knows. */
  revision: number;
};

/**
 * Whether a stored place was saved on another device after the player's own.
 * The revision tells, whatever the devices' clocks say; they only decide over
 * a place that never reached the server, as they would there.
 */
export const isNewerPlace = (
  stored: { reachedAt: number; revision: number },
  own: OwnPlace,
) =>
  stored.revision > own.revision &&
  (own.sent || stored.reachedAt > own.reachedAt);
