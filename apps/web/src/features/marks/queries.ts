import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

const fetchMarks = async (bookId: string) =>
  (
    await unwrap(
      api.books[":bookId"].marks.$get({ param: { bookId }, query: {} }),
    )
  ).items;

export type BookMarks = Awaited<ReturnType<typeof fetchMarks>>;

export const marksQuery = (bookId: string) =>
  queryOptions({
    queryKey: queryKeys.marks.book(bookId),
    queryFn: () => fetchMarks(bookId),
    // Another device may have set one, or a new file moved them.
    staleTime: 0,
  });
