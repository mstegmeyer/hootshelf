import { useSyncExternalStore } from "react";
import type { LibraryQuery } from "../../data/library.ts";
import { onSessionReset } from "../session/session.ts";

// The Library's search, filters and sort, shared with its sort-and-filter
// sheet, which is a screen of its own. They last until the app is closed.
let query: LibraryQuery = {};
const listeners = new Set<() => void>();

export function subscribeLibraryQuery(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getLibraryQuery = () => query;

export function useLibraryQuery() {
  return useSyncExternalStore(subscribeLibraryQuery, getLibraryQuery);
}

// The search and filters name books of the copy that is about to be emptied.
onSessionReset(() => {
  query = {};
  for (const listener of listeners) listener();
});

export function changeLibraryQuery(changes: Partial<LibraryQuery>) {
  query = { ...query, ...changes };
  // As the web's address keeps it: only under a series, where no sort means
  // the order by number, is "added" a sort of its own.
  if (!query.series && query.sort === "added") {
    query = { ...query, sort: undefined };
  }
  for (const listener of listeners) listener();
}

/**
 * Only the series's books, by number, as a book's series line on the web
 * opens the Library: without the search, filters and sort set before.
 */
export function showSeriesInLibrary(seriesId: string) {
  query = {};
  changeLibraryQuery({ series: seriesId });
}

/**
 * Only the books of a place and of the places inside it, as its row on
 * Locations opens the Library: without the search, filters and sort set before.
 */
export function showPlaceInLibrary(locationId: string) {
  query = {};
  changeLibraryQuery({ locationId });
}

/** Anything the sheet sets; the filter button shows a dot for it. */
export const hasSortOrFilters = (q: LibraryQuery) =>
  Boolean(
    q.sort || q.locationId || q.format || q.reading || q.genre || q.series,
  );

export const hasSearchOrFilters = (q: LibraryQuery) =>
  Boolean(q.q?.trim() || hasSortOrFilters(q));

export const sorts = ["added", "title", "author"] as const;
export const formats = ["print", "ebook", "audiobook"] as const;
export const readingFilters = [
  "want",
  "reading",
  "read",
  "abandoned",
  "none",
] as const;
