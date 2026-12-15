import { normalizeIsbn } from "@hootshelf/core";

export const availabilities = ["shelf", "lent"] as const;
export const formats = ["print", "ebook", "audiobook"] as const;
export const readingFilters = [
  "want",
  "reading",
  "read",
  "abandoned",
  "none",
] as const;
export const sorts = ["added", "title", "author"] as const;
export const owns = ["borrowed", "reading-list"] as const;

/** Search params that open the "Add a book" dialog from any app route. */
export type AddBookSearch = {
  /** Opens the "Add a book" dialog. */
  add?: boolean;
  /** Preselects how the added book is owned. */
  own?: (typeof owns)[number];
  /** Opens the dialog's manual entry with this ISBN. */
  isbn?: string;
  /** Opens the dialog's title search and searches the catalogues for this. */
  title?: string;
  /** Opens the dialog's ISBN lookup and looks this ISBN up. */
  lookupIsbn?: string;
};

/** The Library's state in the URL, so going back restores it. */
export type LibrarySearch = {
  q?: string;
  location?: string;
  availability?: (typeof availabilities)[number];
  format?: (typeof formats)[number];
  reading?: (typeof readingFilters)[number];
  /** A genre's id, or "none". */
  genre?: string;
  /** A series's id. */
  series?: string;
  /** "added" is only kept under a series, where leaving it out means the series order. */
  sort?: (typeof sorts)[number];
} & AddBookSearch;

const oneOf = <T extends string>(values: readonly T[], value: unknown) =>
  values.find((v) => v === value);

const text = (value: unknown) =>
  typeof value === "string" && value ? value : undefined;

export function parseAddBookSearch(
  search: Record<string, unknown>,
): AddBookSearch {
  return {
    add: search.add === true || undefined,
    own: oneOf(owns, search.own),
    isbn: text(search.isbn),
    title: text(search.title),
    lookupIsbn: text(search.lookupIsbn),
  };
}

export function parseLibrarySearch(
  search: Record<string, unknown>,
): LibrarySearch {
  const series = text(search.series);
  return {
    q: text(search.q),
    location: text(search.location),
    availability: oneOf(availabilities, search.availability),
    format: oneOf(formats, search.format),
    reading: oneOf(readingFilters, search.reading),
    genre: text(search.genre),
    series,
    sort: oneOf(series ? sorts : (["title", "author"] as const), search.sort),
    ...parseAddBookSearch(search),
  };
}

export type LibraryFilters = Omit<LibrarySearch, keyof AddBookSearch>;

export const filtersOf = ({
  add: _add,
  own: _own,
  isbn: _isbn,
  title: _title,
  lookupIsbn: _lookupIsbn,
  ...filters
}: LibrarySearch): LibraryFilters => filters;

export const hasFilters = (filters: LibraryFilters) =>
  Object.values(filters).some((value) => value !== undefined);

/**
 * Opens the "Add a book" dialog on a catalogue lookup of a library search:
 * the ISBN lookup when the search is an ISBN, the title search otherwise.
 */
export function catalogueLookupOf(q: string): AddBookSearch {
  const isbn = normalizeIsbn(q);
  return isbn
    ? { add: true, lookupIsbn: isbn }
    : { add: true, title: q.trim() };
}
