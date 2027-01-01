import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError, api, unwrap } from "../../lib/api";
import { type HeldKey, useHeld, useHeldDeletions } from "../../lib/held";
import { whileHere } from "../../lib/page-left";
import { invalidateHeld, queryKeys } from "../../lib/query-keys";
import { awaitMoves } from "./open-moves";
import type { CurrentReading } from "./queries";

export type Seen = Pick<CurrentReading, "id" | "status">;

/**
 * The key of a read-through that is cleared while that can be undone. With
 * its status: what became of it since then is not what was cleared.
 */
export const statusKey = ({ id, status }: Seen): HeldKey =>
  `status:${id}:${status}`;

/** The key of every clearing of a book, also of a status it no longer has. */
export const clearingKey = (bookId: string): HeldKey => `status:${bookId}`;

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

/** Tells of a read-through whether it counts as cleared. */
export function useIsCleared() {
  const { has } = useHeld();
  return (read: Seen | null) => read !== null && has(statusKey(read));
}

/**
 * Takes the clearings of a book back, for whatever sets its status: that can
 * become the cleared one again, which would then go although it is new.
 * False while one is being sent.
 */
export function useDropClearing() {
  const { undo } = useHeldDeletions();
  return (bookId: string) => undo(clearingKey(bookId));
}

/** Clears the status of a book in a while, until when it can be undone. */
export function useHoldClearing(book: { id: string; title: string }) {
  const { t } = useTranslation("reading");
  const queryClient = useQueryClient();
  const { hold } = useHeld();
  const clearStatus = useClearStatus();
  return (seen: Seen) => {
    // Now, as their undo would look like that of the clearing. A place that
    // does not arrive would go with the status anyway.
    const arrived = awaitMoves(book.id).catch(() => null);
    const keys = [statusKey(seen), clearingKey(book.id)];
    // The last page may be on its way, which finishes what is cleared.
    if (seen.status === "reading") {
      keys.push(statusKey({ ...seen, status: "read" }));
    }
    hold({
      keys,
      name: t("book.statusOf", { title: book.title }),
      send: async (init) => {
        const last = await whileHere(arrived);
        const finished = last?.state.current;
        return clearStatus(book.id, finished ?? seen, init).catch(
          ignoreChanged,
        );
      },
      refresh: () =>
        invalidateHeld(queryClient, "reading", queryKeys.reading.book(book.id)),
    });
  };
}
