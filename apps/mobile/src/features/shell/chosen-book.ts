import { router } from "expo-router";
import { useSyncExternalStore } from "react";
import { bookHref } from "../books/book-href.ts";
import { onSessionReset } from "../session/session.ts";

export type BookTab = "library" | "reading" | "household" | "loans";

const chosen: Record<BookTab, string | null> = {
  library: null,
  reading: null,
  household: null,
  loans: null,
};
const listeners = new Set<() => void>();
let paneShown = false;

/** The tab that a pathname is in, as `bookHref` decides it. */
export function tabOfPath(pathname: string): BookTab {
  if (pathname.startsWith("/reading")) return "reading";
  if (pathname.startsWith("/more/household")) return "household";
  if (pathname.startsWith("/loans")) return "loans";
  return "library";
}

/** The book each tab shows in its pane, kept while the app runs. */
export function useChosenBook(tab: BookTab) {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => chosen[tab],
  );
}

export function chooseBook(tab: BookTab, id: string | null) {
  if (chosen[tab] === id) return;
  chosen[tab] = id;
  for (const listener of listeners) listener();
}

// The books chosen belong to the copy that is about to be emptied.
onSessionReset(() => {
  for (const tab of ["library", "reading", "household", "loans"] as const) {
    chooseBook(tab, null);
  }
});

/** Set by the tabs while they show a pane, so that taps know what to do. */
export function setPaneShown(shown: boolean) {
  paneShown = shown;
}

export const isPaneShown = () => paneShown;

/** Chooses the book in the pane where there is one, else pushes its page. */
export function openBook(from: string, id: string) {
  if (paneShown && !from.startsWith("/statistics")) {
    chooseBook(tabOfPath(from), id);
  } else {
    router.push(bookHref(from, id));
  }
}
