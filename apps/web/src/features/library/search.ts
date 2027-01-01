import type { Facet } from "@hootshelf/core";
import type { TFunction } from "i18next";
import type { FindOptions } from "../find/use-find";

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
export const views = ["covers", "shelves", "list"] as const;
export type LibraryView = (typeof views)[number];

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
  /** Opens the dialog's manual entry with this title. */
  byHand?: string;
};

/**
 * What the words of an address ask "Find or add" for. Nothing for a bare
 * `add`: a file is still added in the old window.
 */
export function findOptionsOf({
  add,
  own,
  start,
  isbn,
  title,
  lookupIsbn,
  byHand,
}: AddBookSearch): FindOptions | null {
  const byHandGiven = byHand !== undefined || isbn !== undefined;
  const text = lookupIsbn ?? title;
  if (!add || !(own || start || byHandGiven || text !== undefined)) return null;
  return {
    text,
    wish: own === "reading-list",
    own: own === "borrowed" ? own : undefined,
    start,
    byHand: byHandGiven ? { title: byHand || undefined, isbn } : undefined,
  };
}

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
  /** A link can ask for a view; it is not kept in the address. */
  view?: LibraryView;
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
    byHand: typeof search.byHand === "string" ? search.byHand : undefined,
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
    view: oneOf(views, search.view),
    sort: oneOf(series ? sorts : (["title", "author"] as const), search.sort),
    ...parseAddBookSearch(search),
  };
}

export type LibraryFilters = Omit<LibrarySearch, keyof AddBookSearch | "view">;

export const filtersOf = ({
  add: _add,
  own: _own,
  start: _start,
  isbn: _isbn,
  title: _title,
  lookupIsbn: _lookupIsbn,
  view: _view,
  ...filters
}: LibrarySearch): LibraryFilters => filters;

/** What the filter panel offers, in its order. */
export const filterKeys = [
  "location",
  "reading",
  "format",
  "genre",
  "series",
  "narrator",
] as const;
export type FilterKey = (typeof filterKeys)[number];

/** The counts of every filter's values. */
export type Facets = Record<FilterKey, Facet>;

export const filterCount = (filters: LibraryFilters) =>
  filterKeys.filter((key) => filters[key] !== undefined).length;

/** Clears the panel's filters; the search and the sort stay. */
export const noFilters: Pick<LibrarySearch, FilterKey> = {
  location: undefined,
  reading: undefined,
  format: undefined,
  genre: undefined,
  series: undefined,
  narrator: undefined,
};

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
 * or filter is active), otherwise the books.
 */
export const summaryText = (
  t: TFunction<"library">,
  books: number,
  shown?: number,
) =>
  shown === undefined
    ? t("books", { count: books })
    : t("booksOf", { shown, count: books });
