import { userPrefixes } from "../../lib/storage";

type StorageReadWrite = Pick<
  Storage,
  "length" | "key" | "getItem" | "setItem" | "removeItem"
>;

const entryPrefix = userPrefixes.readerEntry;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export const readerEntryKey = (bookId: string, date: string) =>
  `${entryPrefix}${bookId}.${date}`;

/** Removes daily reader progress entry ids from earlier days. */
export function pruneReaderEntryKeys(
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

/**
 * Returns today's automatic reader progress entry id for `bookId`, creating it
 * and pruning older days. Separate from the audiobook player's prefix so page
 * and time entries never collide on the same UUID.
 */
export function readerEntryIdFor(
  storage: StorageReadWrite,
  bookId: string,
  today: string,
  createId: () => string = () => crypto.randomUUID(),
): string {
  pruneReaderEntryKeys(storage, today);
  const key = readerEntryKey(bookId, today);
  const existing = storage.getItem(key);
  if (existing) return existing;
  const id = createId();
  storage.setItem(key, id);
  return id;
}

/** Whether automatic reading progress should be sent for the current reading state and page. */
export function shouldLogPageProgress(
  status: string | undefined,
  page: number | null,
  lastLogged: number | null,
): boolean {
  return (
    status === "reading" && page !== null && page > 0 && page !== lastLogged
  );
}
