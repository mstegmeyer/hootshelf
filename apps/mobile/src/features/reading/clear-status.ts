import { useTranslation } from "react-i18next";
import { waitingCount } from "../../data/queue-list.ts";
import type { ReadingStatus } from "../../data/queue-types.ts";
import { localDb } from "../../local-db.ts";
import { callServer, errorCode } from "../server/call.ts";
import { type HeldKey, heldDeletions, useHeld } from "../sync/held.ts";
import { refresh, refreshCopy } from "../sync/refresh.ts";

type Seen = { id: string; status: ReadingStatus };

/**
 * The key of a read-through that is cleared while that can be undone. With
 * its status: what became of it since then is not what was cleared.
 */
export const statusKey = ({ id, status }: Seen): HeldKey =>
  `status:${id}:${status}`;

/** The key of every clearing of a book, also of a status it no longer has. */
export const clearingKey = (bookId: string): HeldKey => `status:${bookId}`;

/**
 * Clears the status of a book as long as it is the one that was `seen`;
 * resolves to whether the book is still in the library.
 */
export async function clearStatus(bookId: string, seen: Seen) {
  // The server may not know of what was seen yet, and would keep it.
  if (waitingCount(localDb) > 0) await refresh();
  const { bookKept } = await callServer((api) =>
    api.reading.books[":bookId"].$delete({
      param: { bookId },
      query: { readingId: seen.id, status: seen.status },
    }),
  );
  return bookKept;
}

/** Tells of a read-through whether it counts as cleared. */
export function useIsCleared() {
  const { has } = useHeld();
  return (read: Seen) => has(statusKey(read));
}

/**
 * Takes the clearings of a book back, for whatever sets its status: that can
 * become the cleared one again, which would then go although it is new.
 * False while one is being sent.
 */
export const dropClearing = (bookId: string) =>
  heldDeletions.drop(clearingKey(bookId));

/**
 * Clears the status of a book in a while, until when it can be undone.
 * `onLeave` is called when that took the book out of the library.
 */
export function useHoldClearing(
  book: { id: string; title: string },
  onLeave: () => void,
) {
  const { t } = useTranslation("reading");
  const { hold } = useHeld();
  return (seen: Seen) =>
    hold({
      keys: [statusKey(seen), clearingKey(book.id)],
      name: t("book.statusOf", { title: book.title }),
      send: async () => {
        try {
          if (!(await clearStatus(book.id, seen))) onLeave();
        } catch (error) {
          // What was set since then is newer than the clearing, so it stays.
          if (errorCode(error as Error) !== "reading_changed") throw error;
        }
      },
      refresh: refreshCopy,
    });
}
