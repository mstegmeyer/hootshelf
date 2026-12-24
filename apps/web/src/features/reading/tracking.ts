import { isUnauthorizedError } from "../../lib/query-client";
import { randomId } from "../../lib/random-id";
import { userPrefixes } from "../../lib/storage";

export type StorageReadWrite = Pick<
  Storage,
  "length" | "key" | "getItem" | "setItem" | "removeItem"
>;

/**
 * Whose automatic entries: the player's hold a time and the reader's a page,
 * so they never share an id.
 */
export type EntryOwner = "playerEntry" | "readerEntry";

export type ReadThrough = { id: string; status: string };

/** What to ask before a book opens that is not being read. */
export type Question = "start" | "again" | "pickUp";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export const entryKey = (owner: EntryOwner, bookId: string, date: string) =>
  `${userPrefixes[owner]}${bookId}.${date}`;

export const lookingKey = (bookId: string) =>
  `${userPrefixes.playerLooking}${bookId}`;

/** The read-through and its status as remembered with "Just looking". */
export const lookingState = (current: ReadThrough | null) =>
  current ? `${current.id}:${current.status}` : "none";

/** "Just looking" holds until the read-through or its status changes. */
export const stillLooking = (
  stored: string | null,
  current: ReadThrough | null,
) => stored !== null && stored === lookingState(current);

/** The question for a read-through, `null` when it is read or only looked at. */
export function questionFor(
  current: ReadThrough | null,
  looking: string | null,
): Question | null {
  if (current?.status === "reading" || stillLooking(looking, current)) {
    return null;
  }
  if (current?.status === "read") return "again";
  if (current?.status === "abandoned") return "pickUp";
  return "start";
}

/** Removes the entry ids of earlier days so localStorage does not grow unboundedly. */
export function pruneEntryKeys(
  storage: Pick<Storage, "length" | "key" | "removeItem">,
  owner: EntryOwner,
  today: string,
) {
  const stale: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(userPrefixes[owner])) continue;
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
  owner: EntryOwner,
  bookId: string,
  today: string,
  createId: () => string = randomId,
) {
  pruneEntryKeys(storage, owner, today);
  const key = entryKey(owner, bookId, today);
  const existing = storage.getItem(key);
  if (existing) return existing;
  const id = createId();
  storage.setItem(key, id);
  return id;
}

/** Whether automatic progress should be sent for the reading status and the page or time reached. */
export function shouldLogProgress(
  status: string | undefined,
  reached: number | null,
  lastLogged: number | null,
) {
  return (
    status === "reading" &&
    reached !== null &&
    reached > 0 &&
    reached !== lastLogged
  );
}

/** Re-throws an expired-session error so global 401 handling runs; ignores every other failure. */
export function ignoreUnlessUnauthorized(error: unknown): void {
  if (isUnauthorizedError(error)) throw error;
}
