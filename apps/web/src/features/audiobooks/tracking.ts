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

/** Converts Media Session `seekto` details (in seconds) into player milliseconds. */
export function seekTimeToMs(
  details: Pick<MediaSessionActionDetails, "seekTime">,
) {
  const seconds = details.seekTime ?? 0;
  return Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : 0;
}

/** Builds a valid MediaPositionState (in seconds), or null when values are invalid. */
export function positionStateOf(
  durationMs: number,
  positionMs: number,
  playbackRate: number,
): MediaPositionState | null {
  const duration = durationMs / 1000;
  const position = positionMs / 1000;
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Number.isFinite(position) ||
    !Number.isFinite(playbackRate) ||
    playbackRate <= 0
  ) {
    return null;
  }
  return {
    duration,
    playbackRate,
    position: Math.min(Math.max(position, 0), duration),
  };
}

/** Updates `navigator.mediaSession` position state when supported and values are valid. */
export function syncPositionState(
  mediaSession: Pick<MediaSession, "setPositionState"> | undefined,
  durationMs: number,
  positionMs: number,
  playbackRate: number,
) {
  if (typeof mediaSession?.setPositionState !== "function") return;
  const state = positionStateOf(durationMs, positionMs, playbackRate);
  if (!state) return;
  try {
    mediaSession.setPositionState(state);
  } catch {
    // Some browsers reject position updates during transient states.
  }
}
