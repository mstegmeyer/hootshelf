import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { type BookDetail, getBook } from "../../data/library.ts";
import { LocalRefusal, removeBooks } from "../../data/queue.ts";
import { localDb } from "../../local-db.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { getSession } from "../session/session.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { heldDeletions, useHeld } from "../sync/held.ts";
import { refreshCopy } from "../sync/refresh.ts";
import { queueChange } from "../sync/save-change.ts";
import { heldBook, heldCopy, lastToGo } from "./removal.ts";

/** What removing a book takes along, and nothing somebody adds meanwhile. */
export const removalOf = (book: BookDetail) => ({
  bookIds: [book.id],
  only: {
    copyIds: book.copies.map((copy) => copy.id),
    files: book.files.map(({ id, createdAt }) => ({ id, createdAt })),
  },
});

/**
 * Removes a book from the library in a while, until when that can be undone.
 * Only for one without files, which nothing would bring back.
 */
export function useHoldBook() {
  const { t } = useTranslation("books");
  const { hold } = useHeld();
  const errorMessage = useErrorMessage();
  return (book: BookDetail) =>
    hold({
      keys: [heldBook(book.id)],
      name: book.title,
      message: t("copies.removedBook", { title: book.title }),
      send: async () =>
        queueChange((db, actor) => removeBooks(db, actor, removalOf(book))),
      refresh: null,
      errorMessage: (error) =>
        error instanceof LocalRefusal && error.code === "copy_lent"
          ? t("remove.lentUnknown")
          : errorMessage(error),
    });
}

/**
 * The same for a copy, which can take the book along; `onLeave` runs when it
 * did.
 */
export function useHoldCopy(book: BookDetail, onLeave: () => void) {
  const { t } = useTranslation("books");
  const { hold } = useHeld();
  const errorMessage = useErrorMessage();
  const last = lastToGo(
    book,
    useSyncExternalStore(heldDeletions.subscribe, heldDeletions.keys),
  );

  /** Whether the row said that the book leaves the library with the copy. */
  const wasLast = (copyId: string) => {
    const shown =
      getBook(localDb, book.id, getSession().user?.id ?? "") ?? book;
    return (
      lastToGo(shown, heldDeletions.keys()) === heldCopy(copyId) &&
      // One sent at the same time, as on leaving the app, may still be there.
      shown.copies.every(
        ({ id }) =>
          id === copyId || heldDeletions.phase(heldCopy(id)) !== "sending",
      )
    );
  };

  return {
    /** What stands in place of a copy that is held. */
    heldLabel: (copyId: string) => {
      const removed = t("copies.removedCopy");
      return heldCopy(copyId) === last
        ? t("contents.lastRemoved", { removed })
        : removed;
    },
    removeCopy: (copyId: string) =>
      hold({
        keys: [heldCopy(copyId)],
        name: t("copies.copyOf", { title: book.title }),
        send: async () => {
          const { bookKept, bookInLibrary } = await callServer((api) =>
            api.books[":id"].copies[":copyId"].$delete({
              param: { id: book.id, copyId },
            }),
          );
          if (!bookKept) onLeave();
          else if (bookInLibrary && wasLast(copyId)) {
            showSnackbar({ message: t("remove.stays", { title: book.title }) });
          }
        },
        refresh: refreshCopy,
        errorMessage: (error) =>
          errorCode(error) === "copy_lent"
            ? t("copies.lentOut")
            : errorMessage(error),
      }),
  };
}
