import { isUnauthorizedError } from "../../lib/query-client";

type StorageReadWrite = Pick<
  Storage,
  "length" | "key" | "getItem" | "setItem" | "removeItem"
>;

const entryPrefix = "player.entry.";

/** What the player has open, kept so that it comes back after a reload. */
export const openKey = "player.open";

export type PlayerBook = {
  id: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
};

export type OpenPlayer = { book: PlayerBook; fileId: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads the stored `player.open` value; `null` when there is none or it is malformed. */
export function parseOpenPlayer(stored: string | null): OpenPlayer | null {
  if (stored === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return null;
  }
  if (!isRecord(value) || !isRecord(value.book)) return null;
  const { fileId } = value;
  const { id, title, authors, coverUrl } = value.book;
  if (
    typeof fileId !== "string" ||
    fileId === "" ||
    typeof id !== "string" ||
    id === "" ||
    typeof title !== "string" ||
    !Array.isArray(authors) ||
    !authors.every((author) => typeof author === "string") ||
    (coverUrl !== null && typeof coverUrl !== "string")
  ) {
    return null;
  }
  return { book: { id, title, authors, coverUrl }, fileId };
}
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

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

export const entryKey = (bookId: string, date: string) =>
  `${entryPrefix}${bookId}.${date}`;

export const lookingKey = (bookId: string) => `player.looking.${bookId}`;

/** The read-through and its status as remembered with "Just looking". */
export const lookingState = (current: { id: string; status: string } | null) =>
  current ? `${current.id}:${current.status}` : "none";

/** "Just looking" holds until the read-through or its status changes. */
export const stillLooking = (
  stored: string | null,
  current: { id: string; status: string } | null,
) => stored !== null && stored === lookingState(current);

/** Removes daily progress entry ids from earlier days so localStorage does not grow unboundedly. */
export function pruneEntryKeys(
  storage: Pick<Storage, "length" | "key" | "removeItem">,
  today: string,
) {
  const stale: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(entryPrefix)) continue;
    const dot = key.lastIndexOf(".");
    const date = key.slice(dot + 1);
    if (isoDate.test(date) && date < today) {
      stale.push(key);
    }
  }
  for (const key of stale) {
    storage.removeItem(key);
  }
}

/** Returns today's automatic progress entry id for `bookId`, creating it and pruning older days. */
export function entryIdFor(
  storage: StorageReadWrite,
  bookId: string,
  today: string,
  createId: () => string = () => crypto.randomUUID(),
) {
  pruneEntryKeys(storage, today);
  const key = entryKey(bookId, today);
  const existing = storage.getItem(key);
  if (existing) return existing;
  const id = createId();
  storage.setItem(key, id);
  return id;
}

/** Whether automatic listening progress should be sent for the current reading state and time. */
export function shouldLogProgress(
  status: string | undefined,
  at: number,
  lastLogged: number | null,
) {
  return status === "reading" && at > 0 && at !== lastLogged;
}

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

/** Re-throws an expired-session error so global 401 handling runs; ignores every other failure. */
export function ignoreUnlessUnauthorized(error: unknown): void {
  if (isUnauthorizedError(error)) throw error;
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
