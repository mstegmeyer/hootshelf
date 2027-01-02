import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { apiFilters, type LibraryFilters } from "./search";

const pageSize = 30;

const fetchPage = async (filters: LibraryFilters, cursor?: string) => ({
  ...(await unwrap(
    api.books.$get({
      query: { ...apiFilters(filters), cursor, limit: String(pageSize) },
    }),
  )),
  /** Kept with the books, which stay in sight while other filters are set. */
  filters,
});

type LibraryPage = Awaited<ReturnType<typeof fetchPage>>;
export type LibraryItem = LibraryPage["items"][number];

export const libraryQuery = (filters: LibraryFilters) =>
  infiniteQueryOptions({
    queryKey: queryKeys.library.books(filters),
    queryFn: ({ pageParam }) => fetchPage(filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/** In the order of the phone's shelves, whatever the list is sorted by. */
export const shelvesQuery = ({ sort: _sort, ...filters }: LibraryFilters) =>
  queryOptions({
    queryKey: queryKeys.library.shelves(filters),
    queryFn: async () => ({
      ...(await unwrap(
        api.books.shelves.$get({
          query: { ...apiFilters(filters), sort: "author" },
        }),
      )),
      /** Kept with the books, which stay in sight while other filters are set. */
      filters,
    }),
  });

/** The book as the list shows it that was loaded last of those with it. */
export const knownBook = (queryClient: QueryClient, id: string) =>
  queryClient
    .getQueryCache()
    .findAll({ queryKey: queryKeys.library.lists() })
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .flatMap(({ state }) => {
      const list = state.data as InfiniteData<LibraryPage> | undefined;
      return list?.pages.flatMap(({ items }) => items) ?? [];
    })
    .find((item) => item.id === id);

export const summaryQuery = queryOptions({
  queryKey: queryKeys.library.summary(),
  queryFn: () => unwrap(api.books.summary.$get()),
});

/** Books close to a search with a typo, for "Did you mean". */
export const suggestionsQuery = (q: string) =>
  queryOptions({
    queryKey: queryKeys.library.suggestions(q),
    queryFn: () => unwrap(api.books.suggestions.$get({ query: { q } })),
  });

/** Proxies refuse an address of more than about 8 kB. */
const maxWithout = 150;

/**
 * The counts of the filters' values, without the books about to go; the sort
 * does not change them.
 */
export const facetsQuery = (
  { sort: _sort, ...filters }: LibraryFilters,
  going: string[],
) => {
  const without = going.slice(0, maxWithout);
  return queryOptions({
    queryKey: queryKeys.library.facets(filters, without),
    queryFn: () =>
      unwrap(
        api.books.facets.$get({
          query: {
            ...apiFilters(filters),
            without: without.join(",") || undefined,
          },
        }),
      ),
    // Once books have gone, the counts from before would show for a moment.
    gcTime: 0,
  });
};
