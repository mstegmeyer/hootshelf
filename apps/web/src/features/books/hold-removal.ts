import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { type HeldKey, useHeld, useHeldDeletions } from "../../lib/held";
import { invalidateHeld, queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { lastLibraryFilters } from "../library/return-to-library";
import { useUploadRuns } from "../uploads/upload-runs";
import { joinWaiting } from "./hold-together";
import {
  type BookDetail,
  bookQuery,
  type CopyDetail,
  type FileDetail,
  removeFile,
} from "./queries";
import {
  heldBook,
  heldCopy,
  heldFile,
  lastToGo,
  lentTitle,
  type Removable,
  removalOutcome,
  removeInParts,
} from "./removal";

const isCopyLent = (error: Error): error is ApiError =>
  error instanceof ApiError && error.code === "copy_lent";
const isFolderAway = (error: Error) =>
  error instanceof ApiError && error.code === "folder_unavailable";

/** What there is to say about books that could not go. */
export function useRemovalTexts() {
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  return {
    /** Nothing when none of them stays. */
    staying: (titles: string[]) => {
      if (titles.length === 0) return undefined;
      return titles.length === 1
        ? t("remove.stays", { title: titles[0] })
        : t("remove.staysMany", { count: titles.length });
    },
    /** Why the server refused; of several `books` it names the lent one. */
    refused: (error: Error, books: Removable[]) => {
      if (!isCopyLent(error)) return errorMessage(error);
      const title = lentTitle(books, error.details.bookId);
      return title ? t("remove.lent", { title }) : t("remove.lentUnknown");
    },
  };
}

/**
 * Removes books from the library in a while, until when that can be undone.
 * Only for books about which `needsQuestion` has none.
 */
export function useHoldBooks() {
  const { t } = useTranslation(["books", "library"]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const { hold } = useHeld();
  const deletions = useHeldDeletions();
  const texts = useRemovalTexts();
  /** `note` follows what the message says. */
  return (removed: Removable[], note?: string) => {
    const books = joinWaiting(deletions, removed);
    if (books.length === 0) return;
    const only = books.length === 1 ? books[0] : undefined;
    const count = books.length;
    hold({
      keys: books.map((book) => heldBook(book.id)),
      name: only?.title ?? t("library:books", { count }),
      message: [
        only
          ? t("copies.removedBook", { title: only.title })
          : t("remove.done", { count }),
        note,
      ]
        .filter(Boolean)
        .join(" "),
      send: async (init) => {
        const answer = await removeInParts(books, (json) =>
          unwrap(api.books.remove.$post({ json }, { init })),
        );
        const { staying } = removalOutcome(answer.sent, answer);
        const message = [
          texts.staying(staying),
          answer.error && texts.refused(answer.error, books),
        ]
          .filter(Boolean)
          .join(" ");
        if (!message) return;
        toast({ message, tone: answer.error ? "error" : undefined });
      },
      refresh: () => {
        // On the way back, a page would show the book before it is fetched.
        for (const { id } of books) {
          const queryKey = queryKeys.books.detail(id);
          queryClient.removeQueries({ queryKey, type: "inactive" });
        }
        return invalidateHeld(
          queryClient,
          "booksRemoved",
          queryKeys.library.books(lastLibraryFilters()),
          { exact: true },
        );
      },
      // The refusal has named the only one already.
      errorMessage: (error) => texts.refused(error, only ? [] : books),
    });
  };
}

/** Which of the copies and files takes the book along, while all of them go. */
export function useLastToGo(book: BookDetail | undefined) {
  const { subscribe, keys } = useHeldDeletions();
  const held = useSyncExternalStore(subscribe, keys);
  return book && lastToGo(book, held);
}

/** Whether a file is on its way, which would be lost without the book. */
export const useIsUploading = (bookId: string) =>
  useUploadRuns().some(
    (run) => run.bookId === bookId && run.state === "running",
  );

/** The same for what a book consists of, which can take the book along. */
export function useHoldContents(book: BookDetail) {
  const { t } = useTranslation("books");
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const { hold } = useHeld();
  const { keys, sending } = useHeldDeletions();
  const last = useLastToGo(book);
  const isUploading = useIsUploading(book.id);
  const refresh = () =>
    invalidateHeld(queryClient, "catalogue", queryKeys.books.detail(book.id));

  /** Whether the page said that the book leaves the library with it. */
  const wasLast = (key: HeldKey) => {
    const shown = queryClient.getQueryData(bookQuery(book.id).queryKey) ?? book;
    // What is on its way as well, such as on signing out, may still be there.
    return lastToGo(shown, keys()) === key && sending().size === 1;
  };

  const isOnPage = () => router.state.location.pathname === `/books/${book.id}`;
  const leaveBook = async () => {
    if (!isOnPage()) return;
    const filters = lastLibraryFilters();
    // First, or the library would show the book for a moment.
    await queryClient.refetchQueries({
      queryKey: queryKeys.library.books(filters),
      exact: true,
    });
    if (!isOnPage()) return;
    await router.navigate({ to: "/library", search: filters, replace: true });
    toast({ message: t("copies.removedBook", { title: book.title }) });
  };

  const gone = async (
    key: HeldKey,
    { bookKept, bookInLibrary }: { bookKept: boolean; bookInLibrary: boolean },
  ) => {
    if (!bookKept) await leaveBook();
    else if (bookInLibrary && wasLast(key)) {
      toast({ message: t("remove.stays", { title: book.title }) });
    }
  };

  return {
    /** What takes the place of the thing: that it was `removed`, and the book. */
    heldLabel: (key: HeldKey, removed: string) =>
      key === last ? t("contents.lastRemoved", { removed }) : removed,
    /** Whether the book would go with the thing while an e-book arrives. */
    mustStay: (key: HeldKey) =>
      isUploading && lastToGo(book, new Set([...keys(), key])) !== undefined,
    removeCopy: (copy: CopyDetail) =>
      hold({
        keys: [heldCopy(copy.id)],
        within: heldBook(book.id),
        name: t("copies.copyOf", { title: book.title }),
        send: async (init) =>
          gone(
            heldCopy(copy.id),
            await unwrap(
              api.books[":id"].copies[":copyId"].$delete(
                { param: { id: book.id, copyId: copy.id } },
                { init },
              ),
            ),
          ),
        refresh,
        errorMessage: (error) =>
          isCopyLent(error) ? t("copies.lentOut") : errorMessage(error),
      }),
    /** Only for an entry whose file is not on the disk any more. */
    removeMissingFile: (file: FileDetail) =>
      hold({
        keys: [heldFile(file.id)],
        within: heldBook(book.id),
        name: t("ebook.missingOf", { title: book.title }),
        send: async (init) => {
          const { removed, ...left } = await removeFile(
            file.id,
            // It may come back until then, which nobody would be asked about.
            { createdAt: file.createdAt, missing: true },
            init,
          );
          if (removed) await gone(heldFile(file.id), left);
          else toast({ message: t("ebook.isBack", { title: book.title }) });
        },
        refresh,
        errorMessage: (error) => {
          if (!isFolderAway(error)) return errorMessage(error);
          return file.format === "audio"
            ? t("ebook.audiobookFolderAway")
            : t("ebook.folderAway");
        },
      }),
  };
}
