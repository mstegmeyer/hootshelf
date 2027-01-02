import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

export const nextBooksQuery = (bookId: string) =>
  queryOptions({
    queryKey: queryKeys.reading.next(bookId),
    queryFn: async () =>
      (
        await unwrap(
          api.reading.books[":bookId"].next.$get({ param: { bookId } }),
        )
      ).items,
  });

export type NextBook = Awaited<
  ReturnType<NonNullable<ReturnType<typeof nextBooksQuery>["queryFn"]>>
>[number];
