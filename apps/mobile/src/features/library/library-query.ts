import { useSyncExternalStore } from "react";
import type { LibraryQuery } from "../../data/library.ts";
import { onSessionReset } from "../session/session.ts";
import { showCovers } from "./library-view.ts";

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

/** On Covers, because Shelves shows everything whatever the filters say. */
function showOnly(filter: Partial<LibraryQuery>) {
  query = {};
  changeLibraryQuery(filter);
  showCovers();
}

/**
 * What Find hands over: these words alone, so that filters can then be added.
 * Null takes only the words away.
 */
export function setLibraryText(q: string | null) {
  if (q === null) changeLibraryQuery({ q: undefined });
  else showOnly({ q });
}

/**
 * Only the series's books, by number, as a book's series line on the web
 * opens the Library: without the search, filters and sort set before.
 */
export function showSeriesInLibrary(seriesId: string) {
  showOnly({ series: seriesId });
}

/** Only the books of a genre, as `showSeriesInLibrary` does a series. */
export function showGenreInLibrary(genreId: string) {
  showOnly({ genre: genreId });
}

/** Only the books a narrator reads, as `showSeriesInLibrary` does a series. */
export function showNarratorInLibrary(narrator: string) {
  showOnly({ narrator });
}

/** A filter for a genre that is deleted would leave no book and have no name. */
export function forgetGenre(genreId: string) {
  if (query.genre === genreId) changeLibraryQuery({ genre: undefined });
}

export const filterKeys = [
  "locationId",
  "genre",
  "reading",
  "format",
  "series",
  "narrator",
  "availability",
] as const;
export type FilterKey = (typeof filterKeys)[number];

/** The filters with a chip of their own above the books. */
export const quickChips: readonly { key: FilterKey; value: string }[] = [
  { key: "reading", value: "none" },
  { key: "format", value: "print" },
  { key: "format", value: "ebook" },
  { key: "format", value: "audiobook" },
  { key: "availability", value: "lent" },
];

export const isQuickChip = (key: FilterKey, value: string | undefined) =>
  quickChips.some((chip) => chip.key === key && chip.value === value);

/** Sets a filter, or takes it away when it has this value already. */
export function toggleFilter(key: FilterKey, value: string) {
  changeLibraryQuery({ [key]: query[key] === value ? undefined : value });
}

export const filterCount = (q: LibraryQuery) =>
  filterKeys.filter((key) => q[key]).length;

/** Clears every filter; the sort and the search stay. */
export function clearFilters() {
  changeLibraryQuery(
    Object.fromEntries(filterKeys.map((key) => [key, undefined])),
  );
}

const sorts = ["added", "title", "author"] as const;
export type Sort = (typeof sorts)[number] | "series";

/** The sorts to choose from, the one in use marked by `currentSort`. */
export const sortChoices = (q: LibraryQuery): readonly Sort[] =>
  q.series ? ["series", ...sorts] : sorts;

export const currentSort = (q: LibraryQuery): Sort =>
  q.sort ?? (q.series ? "series" : "added");

export function chooseSort(sort: Sort) {
  // Under a series no sort is the order by number, so "added" is sent;
  // elsewhere `changeLibraryQuery` makes it no sort.
  changeLibraryQuery({ sort: sort === "series" ? undefined : sort });
}
export const formats = ["print", "ebook", "audiobook"] as const;
export const readingFilters = [
  "none",
  "reading",
  "read",
  "want",
  "abandoned",
] as const;
