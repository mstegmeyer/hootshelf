import { todayIso } from "@hootshelf/core";
import {
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { invalidate, queryKeys } from "../../lib/query-keys";

export type LoanList = "lent" | "borrowed" | "returned";
/** Only the loans of one person or of one book. */
export type LoansOf = { contactId?: string; bookId?: string };

// Open loans come with today, so the server puts overdue ones first.
const fetchPage = (list: LoanList, of?: LoansOf, cursor?: string) =>
  list === "returned"
    ? unwrap(api.loans.returned.$get({ query: { ...of, cursor, limit: "20" } }))
    : unwrap(
        api.loans[list].$get({
          query: { ...of, cursor, limit: "20", today: todayIso() },
        }),
      );

export type Loan = Awaited<ReturnType<typeof fetchPage>>["items"][number];

export const loansQuery = (list: LoanList, of?: LoansOf) =>
  infiniteQueryOptions({
    queryKey: queryKeys.loans.list(list, of),
    queryFn: ({ pageParam }) => fetchPage(list, of, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/**
 * Every open loan, for what goes by person: with a part of them somebody would
 * be missing, or have fewer books than they do.
 */
export const openLoansQuery = (list: "lent" | "borrowed") =>
  queryOptions({
    queryKey: queryKeys.loans.open(list),
    queryFn: async () => {
      const loans: Loan[] = [];
      let cursor: string | undefined;
      do {
        const page = await unwrap(
          api.loans[list].$get({ query: { cursor, limit: "100" } }),
        );
        loans.push(...page.items);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return loans;
    },
  });

/**
 * The `id` of a copy's active loan, which the book page does not know. None
 * when the copy has come back meanwhile.
 */
export const fetchCopyLoanId = async (copyId: string) => {
  const { items } = await unwrap(
    api.loans.lent.$get({ query: { copyId, limit: "1" } }),
  );
  return items[0]?.id;
};

/** Refreshes everything that shows loans: lists, people, books and the library. */
export const refreshLoans = (queryClient: QueryClient) =>
  invalidate(queryClient, "loans");
