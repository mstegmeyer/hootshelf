import { useIsMutating } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { type BookDetail, getBook } from "../../data/library.ts";
import { LocalRefusal, removeBooks } from "../../data/queue.ts";
import { localDb } from "../../local-db.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { getSession } from "../session/session.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { type HoldOptions, heldDeletions, useHeld } from "../sync/held.ts";
import { refreshCopy } from "../sync/refresh.ts";
import { queueChange } from "../sync/save-change.ts";
import {
  heldBook,
  heldCopy,
  isLastFile,
  isLeaving,
  lastToGo,
  takesBookAlong,
} from "./removal.ts";

/** What removing books takes along, and nothing somebody adds meanwhile. */
export const removalOf = (...books: BookDetail[]) => ({
  bookIds: books.map((book) => book.id),
  only: {
    copyIds: books.flatMap((book) => book.copies.map((copy) => copy.id)),
    files: books.flatMap((book) =>
      book.files.map(({ id, createdAt }) => ({ id, createdAt })),
    ),
  },
});

/** Takes back the held removals of copies, which go and come with their book. */
export function dropCopies(book: BookDetail) {
  for (const { id } of book.copies) heldDeletions.drop(heldCopy(id));
}

/** The books of the last removal that was held. */
let removed: BookDetail[] = [];

/**
 * Takes back the held removals of the books that go together with this one, so
 * that one message, and one "Undo", stands for all of them.
 */
function joinRemoval(book: BookDetail) {
  const earlier = removed.filter(
    ({ id }) => heldDeletions.phase(heldBook(id)) === "held",
  );
  for (const { id } of earlier) heldDeletions.drop(heldBook(id));
  dropCopies(book);
  removed = [...earlier.filter(({ id }) => id !== book.id), book];
  return removed;
}

export function holdBook(
  book: BookDetail,
  {
    hold,
    t,
    errorMessage,
  }: {
    hold: (options: HoldOptions) => void;
    t: TFunction<["books", "library"]>;
    errorMessage: (error: Error) => string;
  },
) {
  const books = joinRemoval(book);
  const count = books.length;
  /** Those of them that nobody has deleted meanwhile, as they are now. */
  const left = () => books.flatMap(({ id }) => getBook(localDb, id) ?? []);
  hold({
    keys: books.map(({ id }) => heldBook(id)),
    name: count === 1 ? book.title : t("library:books", { count }),
    message:
      count === 1
        ? t("copies.removedBook", { title: book.title })
        : t("remove.done", { count }),
    send: async () => {
      const ids = new Set(left().map(({ id }) => id));
      const going = books.filter(({ id }) => ids.has(id));
      if (going.length === 0) return;
      queueChange((db, actor) => removeBooks(db, actor, removalOf(...going)));
    },
    refresh: null,
    undone: () => books.forEach(dropCopies),
    errorMessage: (error) => {
      if (!(error instanceof LocalRefusal) || error.code !== "copy_lent") {
        return errorMessage(error);
      }
      const lent = left().find(({ copies }) => copies.some(({ loan }) => loan));
      // The refusal has named the only one already.
      return count > 1 && lent
        ? t("remove.lent", { title: lent.title })
        : t("remove.lentUnknown");
    },
  });
}

/**
 * Removes a book from the library in a while, until when that can be undone,
 * together with those whose removal can still be undone.
 * Only for one without files, which nothing would bring back.
 */
export function useHoldBook() {
  const { t } = useTranslation(["books", "library"]);
  const { hold } = useHeld();
  const errorMessage = useErrorMessage();
  return (book: BookDetail) => holdBook(book, { hold, t, errorMessage });
}

export function useIsLeaving(book: BookDetail) {
  return useSyncExternalStore(heldDeletions.subscribe, () =>
    isLeaving(book, heldDeletions.keys()),
  );
}

export function useIsLastFile(book: BookDetail) {
  return useSyncExternalStore(heldDeletions.subscribe, () =>
    isLastFile(book, heldDeletions.keys()),
  );
}

export const ebookUploadKey = (bookId: string) => ["ebook-upload", bookId];

/** Whether an e-book is on its way, which would be lost without the book. */
export const useIsUploading = (bookId: string) =>
  useIsMutating({ mutationKey: ebookUploadKey(bookId) }) > 0;

/**
 * Removes a copy in the same way, which can take the book along; `onLeave` runs
 * when it did.
 */
export function useHoldCopy(book: BookDetail, onLeave: () => void) {
  const { t } = useTranslation("books");
  const { hold } = useHeld();
  const errorMessage = useErrorMessage();
  const held = useSyncExternalStore(
    heldDeletions.subscribe,
    heldDeletions.keys,
  );
  const last = lastToGo(book, held);
  const isUploading = useIsUploading(book.id);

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
    /** Whether the book would go with the copy while an e-book arrives. */
    mustStay: (copyId: string) =>
      isUploading && takesBookAlong(book, copyId, held),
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
