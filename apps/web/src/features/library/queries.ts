import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { apiFilters, type LibraryFilters } from "./search";

const pageSize = 30;

const fetchPage = (filters: LibraryFilters, cursor?: string) =>
  unwrap(
    api.books.$get({
      query: { ...apiFilters(filters), cursor, limit: String(pageSize) },
    }),
  );

export type LibraryItem = Awaited<
  ReturnType<typeof fetchPage>
>["items"][number];

export const libraryQuery = (filters: LibraryFilters) =>
  infiniteQueryOptions({
    queryKey: queryKeys.library.books(filters),
    queryFn: ({ pageParam }) => fetchPage(filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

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

/** The counts of the filters' values; the sort does not change them. */
export const facetsQuery = ({ sort: _sort, ...filters }: LibraryFilters) =>
  queryOptions({
    queryKey: queryKeys.library.facets(filters),
    queryFn: () =>
      unwrap(api.books.facets.$get({ query: apiFilters(filters) })),
  });
