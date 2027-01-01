import { router } from "expo-router";
import { useSyncExternalStore } from "react";
import { bookHref } from "../books/book-href.ts";
import { onSessionReset } from "../session/session.ts";

export type BookTab = "today" | "library" | "people" | "journal" | "find";

/** Where each tab begins; its books open below it, see `bookHref`. */
export const rootPath: Record<BookTab, string> = {
  today: "/",
  library: "/library",
  people: "/people",
  journal: "/journal",
  find: "/find",
};
const tabs = Object.keys(rootPath) as BookTab[];

const chosen: Record<BookTab, string | null> = {
  today: null,
  library: null,
  people: null,
  journal: null,
  find: null,
};
const listeners = new Set<() => void>();
let paneShown = false;

const isBelow = (pathname: string, root: string) =>
  pathname === root || pathname.startsWith(`${root}/`);

/** The tab whose stack a pathname is a page of; none for a sheet's. */
const tabOwning = (pathname: string): BookTab | undefined =>
  pathname === "/" || isBelow(pathname, "/books")
    ? "today"
    : tabs.find((tab) => tab !== "today" && isBelow(pathname, rootPath[tab]));

/** False for a sheet or another page over the tabs. */
export const isPageOfTab = (pathname: string) =>
  tabOwning(pathname) !== undefined;

let under: BookTab = "library";

/** Told by the tabs where the app is, to know which of them lies under a sheet. */
export function noteTab(pathname: string) {
  under = tabOwning(pathname) ?? under;
}

/** The tab that the books of a pathname open in. */
export const tabOfPath = (pathname: string): BookTab =>
  tabOwning(pathname) ?? under;

/** The address of a book's page in a tab, with the book's id. */
export const bookRoute = (tab: BookTab) =>
  new RegExp(`^${rootPath[tab].replace(/\/$/, "")}/books/([^/]+)$`);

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
  for (const tab of tabs) chooseBook(tab, null);
});

/** Set by the tabs while they show a pane, so that taps know what to do. */
export function setPaneShown(shown: boolean) {
  paneShown = shown;
}

export const isPaneShown = () => paneShown;

/** Back to the Library's list, from wherever the app is. */
export function openLibrary() {
  router.dismissTo(rootPath.library);
}

/** Chooses the book in the pane where there is one, else pushes its page. */
export function openBook(from: string, id: string) {
  const tab = tabOfPath(from);
  // Find has no pane: its results open over the full width.
  if (paneShown && tab !== "find") {
    chooseBook(tab, id);
  } else {
    router.push(bookHref(rootPath[tab], id));
  }
}

/** Opens the book on Today from a message, which may be pressed in any tab. */
export function goToBook(id: string) {
  if (paneShown) {
    chooseBook("today", id);
    router.navigate(rootPath.today);
  } else {
    // Not a second time if the page is still open there.
    router.navigate(bookHref(rootPath.today, id));
  }
}
