import { localTimeZone } from "@hootshelf/core";
import {
  infiniteQueryOptions,
  type QueryClient,
  type QueryKey,
  queryOptions,
} from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { invalidate, queryKeys } from "../../lib/query-keys";

export const fetchMyReading = (bookId: string, signal?: AbortSignal) =>
  unwrap(
    api.reading.books[":bookId"].$get(
      { param: { bookId } },
      { init: { signal } },
    ),
  );

export type MyReading = Awaited<ReturnType<typeof fetchMyReading>>;
export type CurrentReading = NonNullable<MyReading["current"]>;

export const myReadingQuery = (bookId: string) =>
  queryOptions({
    queryKey: queryKeys.reading.book(bookId),
    queryFn: () => fetchMyReading(bookId),
  });

export const householdQuery = (bookId: string) =>
  queryOptions({
    queryKey: queryKeys.reading.household(bookId),
    queryFn: async () =>
      (
        await unwrap(
          api.reading.books[":bookId"].household.$get({ param: { bookId } }),
        )
      ).items,
  });

export const currentQuery = queryOptions({
  queryKey: queryKeys.reading.current(),
  queryFn: () => unwrap(api.reading.current.$get()),
});

export type ReadingItem = Awaited<
  ReturnType<NonNullable<typeof currentQuery.queryFn>>
>["items"][number];

const pageSize = 50;
const pages = <Page extends { nextCursor: string | null }>(
  queryKey: QueryKey,
  fetch: (cursor: string | undefined) => Promise<Page>,
) =>
  infiniteQueryOptions({
    queryKey,
    queryFn: ({ pageParam }) => fetch(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const wantQuery = (reach: "within" | "wishlist") =>
  pages(queryKeys.reading.want(reach), (cursor) =>
    unwrap(
      api.reading.want.$get({
        query: { reach, cursor, limit: String(pageSize) },
      }),
    ),
  );

export const finishedQuery = (year: number | "undated") =>
  pages(queryKeys.reading.finished(year), (cursor) =>
    unwrap(
      api.reading.finished.$get({
        query: { year: String(year), cursor, limit: String(pageSize) },
      }),
    ),
  );

export const abandonedQuery = pages(queryKeys.reading.abandoned(), (cursor) =>
  unwrap(
    api.reading.abandoned.$get({ query: { cursor, limit: String(pageSize) } }),
  ),
);

const activityPageSize = 10;

export const householdActivityQuery = pages(
  queryKeys.reading.householdActivity(),
  (cursor) =>
    unwrap(
      api.reading.household.activity.$get({
        query: {
          cursor,
          limit: String(activityPageSize),
          timeZone: localTimeZone(),
        },
      }),
    ),
);

export const householdCurrentQuery = queryOptions({
  queryKey: queryKeys.reading.householdCurrent(),
  queryFn: () => unwrap(api.reading.household.current.$get()),
});

export type HouseholdActivityEvent = Awaited<
  ReturnType<NonNullable<typeof householdActivityQuery.queryFn>>
>["items"][number];

/** Refreshes everything that shows reading status, progress or figures. */
export const refreshReading = (queryClient: QueryClient) =>
  invalidate(queryClient, "reading");

/**
 * Whether a book is still being read, by the newer of the two answers that say
 * so: the page that is not open keeps its old one.
 */
export function isBeingRead(queryClient: QueryClient, bookId: string) {
  const book = queryClient.getQueryState(myReadingQuery(bookId).queryKey);
  const list = queryClient.getQueryState(currentQuery.queryKey);
  if ((list?.dataUpdatedAt ?? 0) > (book?.dataUpdatedAt ?? 0)) {
    return list?.data?.items.some((item) => item.book.id === bookId) ?? false;
  }
  return book?.data?.current?.status === "reading";
}
