import type { LibraryFilters } from "./search";

// The Library remembers how it was left so the book page can lead back to it.
let lastFilters: LibraryFilters = {};

export function rememberLibrary(filters: LibraryFilters) {
  lastFilters = filters;
}

export function lastLibraryFilters(): LibraryFilters {
  return lastFilters;
}
