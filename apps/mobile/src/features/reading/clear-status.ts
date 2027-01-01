import { toIsoDate } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import {
  correctReadingStatus,
  forgetReading,
  type RefusalCode,
  setReadingStatus,
} from "../../data/queue.ts";
import { isBookWaiting, waitingCount } from "../../data/queue-list.ts";
import type { ActiveStatus, ReadingStatus } from "../../data/queue-types.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { getSession, onSessionReset } from "../session/session.ts";
import { type HeldKey, heldDeletions, useHeld } from "../sync/held.ts";
import { refresh, refreshCopy } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";

type Seen = { id: string; status: ReadingStatus };

/**
 * The key of a read-through that is cleared while that can be undone. With
 * its status: what became of it since then is not what was cleared.
 */
export const statusKey = ({ id, status }: Seen): HeldKey =>
  `status:${id}:${status}`;

/** The key of every clearing of a book, also of a status it no longer has. */
export const clearingKey = (bookId: string): HeldKey => `status:${bookId}`;

/** The read-through that decides the book's status on this phone. */
const currentOf = (bookId: string) =>
  getMyReading(localDb, getSession().user?.id ?? "", bookId)?.current ?? null;

const isCurrent = (bookId: string, seen: Seen) => {
  const current = currentOf(bookId);
  return current?.id === seen.id && current.status === seen.status;
};

const forget = (bookId: string, seen: Seen) =>
  forgetReading(localDb, getSession().user?.id ?? "", bookId, seen);

/**
 * Clears the status of a book as long as it is the one that was `seen`;
 * resolves to whether the book is still in the library.
 */
export async function clearStatus(bookId: string, seen: Seen) {
  // The server may not know of what was seen yet, and would keep it.
  if (waitingCount(localDb) > 0) await refresh();
  // A server before 1.3 clears the book's status whatever it is by now.
  if (!isCurrent(bookId, seen)) return true;
  const { bookKept } = await callServer((api) =>
    api.reading.books[":bookId"].$delete({
      param: { bookId },
      query: { readingId: seen.id, status: seen.status },
    }),
  );
  forget(bookId, seen);
  return bookKept;
}

/** Sends a held clearing; `onLeave` is called as for `useHoldClearing`. */
export async function sendClearing(
  bookId: string,
  seen: Seen,
  onLeave: () => void,
) {
  try {
    if (!(await clearStatus(bookId, seen))) onLeave();
  } catch (error) {
    // What somebody set since then is newer than the clearing, so it stays. But
    // the server also knows another status while a change of it is stuck here.
    const isNewer =
      errorCode(error as Error) === "reading_changed" &&
      !isBookWaiting(localDb, bookId);
    if (!isNewer) throw error;
    // A choice that waits builds on the newer status. Without a connection the
    // phone only knows that its own is outdated: the choice goes into the queue
    // then, as in memory it would be lost with the app.
    if (!(await refresh())) forget(bookId, seen);
  }
}

/** Tells of a read-through whether it counts as cleared. */
export function useIsCleared() {
  const { has } = useHeld();
  return (read: Seen) => has(statusKey(read));
}

/**
 * Takes the clearings of a book back, for whatever sets its status: that can
 * become the cleared one again, which would then go although it is new.
 * False while one is being sent, for which there is `replaceClearing`.
 */
export const dropClearing = (bookId: string) =>
  heldDeletions.drop(clearingKey(bookId));

/** By book, the change that waits for the answer to a clearing. */
const afterClearing = new Map<string, () => void>();
onSessionReset(() => afterClearing.clear());

/**
 * Runs `change`, which sets the status of a book, in place of a clearing of it
 * that is held; `change` is told whether there was one. While one is being
 * sent, `change` waits for the answer, and the last of several counts. Returns
 * false when it waits.
 */
export function replaceClearing(
  bookId: string,
  change: (wasCleared: boolean) => void,
): boolean {
  const seen = currentOf(bookId);
  const phase = () => (seen ? heldDeletions.phase(statusKey(seen)) : "none");
  // Once it is cleared, the phone's copy loses it at once. Where it does not,
  // somebody set another status, which comes with the refresh.
  const isAnswered = () =>
    phase() === "none" || (seen !== null && !isCurrent(bookId, seen));

  if (phase() === "held" || isAnswered()) {
    const wasCleared = phase() === "held";
    dropClearing(bookId);
    change(wasCleared);
    return true;
  }
  const isFirst = !afterClearing.has(bookId);
  // What is still there then could not be cleared, and becomes the chosen one.
  afterClearing.set(bookId, () =>
    change(seen !== null && isCurrent(bookId, seen)),
  );
  if (!isFirst) return false;
  const stop = heldDeletions.subscribe(() => {
    if (!isAnswered()) return;
    stop();
    // Later, as an error in here would count as one of the clearing.
    queueMicrotask(() => {
      const next = afterClearing.get(bookId);
      afterClearing.delete(bookId);
      next?.();
    });
  });
  return false;
}

/**
 * Sets the status of a book; one that was cleared and can still be brought back
 * turns into it. `tell` hears why the phone refused it, or null. Returns false
 * when it waits, as `replaceClearing`.
 */
export const chooseStatus = (
  bookId: string,
  status: ActiveStatus,
  tell: (refused: RefusalCode | null) => void,
) =>
  replaceClearing(bookId, (wasCleared) => {
    if (currentOf(bookId)?.status === status) return tell(null);
    const input = { bookId, status, date: toIsoDate(new Date()) };
    tell(
      saveChange((db, actor) =>
        wasCleared
          ? correctReadingStatus(db, actor, input)
          : setReadingStatus(db, actor, input),
      ),
    );
  });

/**
 * Clears the status of a book in a while, until when it can be undone.
 * `onLeave` is called when that took the book out of the library.
 */
export function useHoldClearing(
  book: { id: string; title: string },
  onLeave: () => void,
) {
  const { t } = useTranslation(["reading", "sync"]);
  const { hold } = useHeld();
  const errorMessage = useErrorMessage();
  return (seen: Seen) =>
    hold({
      keys: [statusKey(seen), clearingKey(book.id)],
      name: t("book.statusOf", { title: book.title }),
      send: () => sendClearing(book.id, seen, onLeave),
      refresh: refreshCopy,
      errorMessage: (error) =>
        errorCode(error) === "reading_changed"
          ? t("sync:notSent.reasons.reading_changed")
          : errorMessage(error),
    });
}
