import { useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import type { LibraryFilters } from "./search";

type OpenedFromLibrary = {
  bookId: string;
  historyIndex?: number;
};

// The Library remembers how it was left so the book page can lead back to it.
// Going back in history (rather than pushing a new entry) also restores the
// scroll position and the pages already loaded, as long as the visitor is still
// on the book they opened directly from the Library.
let lastFilters: LibraryFilters = {};
let openedFromLibrary: OpenedFromLibrary | null = null;

export function rememberLibrary(filters: LibraryFilters) {
  lastFilters = filters;
}

export function markOpenedFromLibrary(bookId: string, libraryIndex?: number) {
  openedFromLibrary = {
    bookId,
    historyIndex: libraryIndex === undefined ? undefined : libraryIndex + 1,
  };
}

export function forgetOpenedBook() {
  openedFromLibrary = null;
}

export function lastLibraryFilters(): LibraryFilters {
  return lastFilters;
}

/** True when `history.back()` from `bookId` will land directly on the Library. */
export function shouldUseHistoryBack(
  bookId: string,
  currentHistoryIndex?: number,
): boolean {
  if (!openedFromLibrary || openedFromLibrary.bookId !== bookId) return false;
  if (
    openedFromLibrary.historyIndex !== undefined &&
    currentHistoryIndex !== undefined
  ) {
    return openedFromLibrary.historyIndex === currentHistoryIndex;
  }
  return true;
}

function historyIndexOf(state: { __TSR_index?: number }): number | undefined {
  return typeof state.__TSR_index === "number" ? state.__TSR_index : undefined;
}

/** Props for a link back to the Library. */
export function useReturnToLibrary(bookId: string) {
  const router = useRouter();
  const currentIndex = historyIndexOf(router.state.location.state);
  return {
    to: "/library" as const,
    search: lastFilters,
    onClick: (event: MouseEvent) => {
      if (!shouldUseHistoryBack(bookId, currentIndex)) return;
      event.preventDefault();
      router.history.back();
    },
  };
}
