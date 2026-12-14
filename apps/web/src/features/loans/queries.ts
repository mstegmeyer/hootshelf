import { fromIsoDate } from "@hootshelf/core";
import { infiniteQueryOptions, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { invalidate, queryKeys } from "../../lib/query-keys";

export type LoanList = "lent" | "borrowed" | "returned";

const fetchPage = (list: LoanList, cursor?: string) =>
  unwrap(api.loans[list].$get({ query: { cursor, limit: "20" } }));

export type Loan = Awaited<ReturnType<typeof fetchPage>>["items"][number];

export const loansQuery = (list: LoanList) =>
  infiniteQueryOptions({
    queryKey: queryKeys.loans.list(list),
    queryFn: ({ pageParam }) => fetchPage(list, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/** The active loan of a copy, if it is lent out. */
export const fetchCopyLoan = async (copyId: string) =>
  (await unwrap(api.loans.lent.$get({ query: { copyId, limit: "1" } })))
    .items[0] ?? null;

/** Refreshes everything that shows loans: lists, people, books and the library. */
export const refreshLoans = (queryClient: QueryClient) =>
  invalidate(queryClient, "loans");

/** Whole days from one `YYYY-MM-DD` date to another. */
export const daysBetween = (from: string, to: string) =>
  Math.round(
    (fromIsoDate(to).getTime() - fromIsoDate(from).getTime()) / 86_400_000,
  );

/** After this many days a loan stands out as a long one. */
export const longLoanDays = 60;

/** Whether a loan that started on `startedOn` has run for `longLoanDays` or more by `today`. */
export const isLongLoan = (startedOn: string, today: string) =>
  daysBetween(startedOn, today) >= longLoanDays;
