import { todayIso } from "@hootshelf/core";
import { infiniteQueryOptions, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { invalidate, queryKeys } from "../../lib/query-keys";

export type LoanList = "lent" | "borrowed" | "returned";

// Open loans come with today, so the server puts overdue ones first.
const fetchPage = (list: LoanList, cursor?: string) =>
  list === "returned"
    ? unwrap(api.loans.returned.$get({ query: { cursor, limit: "20" } }))
    : unwrap(
        api.loans[list].$get({
          query: { cursor, limit: "20", today: todayIso() },
        }),
      );

export type Loan = Awaited<ReturnType<typeof fetchPage>>["items"][number];

export const loansQuery = (list: LoanList) =>
  infiniteQueryOptions({
    queryKey: queryKeys.loans.list(list),
    queryFn: ({ pageParam }) => fetchPage(list, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/** The `id` of a copy's active loan, which the book page does not know. */
export const fetchCopyLoanId = async (copyId: string) => {
  const { items } = await unwrap(
    api.loans.lent.$get({ query: { copyId, limit: "1" } }),
  );
  if (!items[0]) throw new Error("The copy is not lent out any more");
  return items[0].id;
};

/** Refreshes everything that shows loans: lists, people, books and the library. */
export const refreshLoans = (queryClient: QueryClient) =>
  invalidate(queryClient, "loans");
