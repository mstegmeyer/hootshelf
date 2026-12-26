import { normalizeIsbn } from "@hootshelf/core";
import type { TFunction } from "i18next";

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
  /** The added book starts as "Reading" today. */
  start?: boolean;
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
  format?: (typeof formats)[number];
  reading?: (typeof readingFilters)[number];
  /** A genre's id, or "none". */
  genre?: string;
  /** A series's id. */
  series?: string;
  /** A narrator's name. */
  narrator?: string;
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
    start: search.start === true || undefined,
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
    format: oneOf(formats, search.format),
    reading: oneOf(readingFilters, search.reading),
    genre: text(search.genre),
    series,
    narrator: text(search.narrator),
    sort: oneOf(series ? sorts : (["title", "author"] as const), search.sort),
    ...parseAddBookSearch(search),
  };
}

export type LibraryFilters = Omit<LibrarySearch, keyof AddBookSearch>;

export const filtersOf = ({
  add: _add,
  own: _own,
  start: _start,
  isbn: _isbn,
  title: _title,
  lookupIsbn: _lookupIsbn,
  ...filters
}: LibrarySearch): LibraryFilters => filters;

/** The filters under the names the API's book queries take them. */
export const apiFilters = ({ location, ...filters }: LibraryFilters) => ({
  ...filters,
  locationId: location,
});

export const hasFilters = (filters: LibraryFilters) =>
  Object.values(filters).some((value) => value !== undefined);

export type LibrarySort = (typeof sorts)[number] | "series";

/**
 * Under a series, no sort means the order by number, so "Recently added" has
 * to be sent; elsewhere it is the absent value.
 */
export function sortParam(
  sort: LibrarySort,
  filters: LibraryFilters,
): LibrarySearch["sort"] {
  if (sort === "series") return undefined;
  return sort === "added" && !filters.series ? undefined : sort;
}

/**
 * Series gaps only make sense on an unfiltered, complete series list in its
 * natural order.
 */
export function showSeriesGaps(
  filters: LibraryFilters,
  hasNextPage: boolean,
): boolean {
  if (!filters.series || hasNextPage) return false;
  const { series: _series, ...rest } = filters;
  return !hasFilters(rest);
}

/** Whether a search or filter narrows the list; the sort alone does not. */
export const isNarrowed = ({ sort: _sort, ...filters }: LibraryFilters) =>
  hasFilters(filters);

/**
 * The Library header's count: "N of M books" while `shown` is given (a search
 * or filter is active), otherwise the books and, when there are some, places.
 */
export function summaryText(
  t: TFunction<"library">,
  summary: { books: number; locations: number },
  shown?: number,
) {
  if (shown !== undefined) return t("booksOf", { shown, count: summary.books });
  let text = t("books", { count: summary.books });
  if (summary.locations > 0)
    text += ` ${t("inPlaces", { count: summary.locations })}`;
  return text;
}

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
