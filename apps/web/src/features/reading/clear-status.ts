import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError, api, unwrap } from "../../lib/api";
import { type HeldKey, useHeld } from "../../lib/held";
import { invalidateHeld, queryKeys } from "../../lib/query-keys";
import type { CurrentReading } from "./queries";

type Seen = Pick<CurrentReading, "id" | "status">;

/** The key of a book whose status is cleared while that can be undone. */
export const statusKey = (bookId: string): HeldKey => `status:${bookId}`;

/**
 * Clears the status of a book, with `seen` only while it is that one. A book
 * that goes with its status takes whoever is on its page to the Reading page.
 */
export function useClearStatus() {
  const router = useRouter();
  return async (bookId: string, seen?: Seen, init?: RequestInit) => {
    const { bookKept } = await unwrap(
      api.reading.books[":bookId"].$delete(
        {
          param: { bookId },
          query: seen ? { readingId: seen.id, status: seen.status } : {},
        },
        { init },
      ),
    );
    if (!bookKept && router.state.location.pathname === `/books/${bookId}`) {
      await router.navigate({ to: "/reading", replace: true });
    }
  };
}

/** What was set since then is newer than the clearing, so it stays. */
const ignoreChanged = (error: Error) => {
  if (!(error instanceof ApiError && error.code === "reading_changed")) {
    throw error;
  }
};

/** Clears the status of a book in a while, until when it can be undone. */
export function useHoldClearing(book: { id: string; title: string }) {
  const { t } = useTranslation("reading");
  const queryClient = useQueryClient();
  const { hold } = useHeld();
  const clearStatus = useClearStatus();
  return (seen: Seen) =>
    hold({
      keys: [statusKey(book.id)],
      name: t("book.statusOf", { title: book.title }),
      send: (init) => clearStatus(book.id, seen, init).catch(ignoreChanged),
      refresh: () =>
        invalidateHeld(queryClient, "reading", queryKeys.reading.book(book.id)),
    });
}
