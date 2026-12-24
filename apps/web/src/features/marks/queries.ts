import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

const fetchMarks = async (bookId: string) =>
  (
    await unwrap(
      api.books[":bookId"].marks.$get({
        param: { bookId },
        query: { highlights: "true" },
      }),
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

const fetchSharedHighlights = async (bookId: string) =>
  (await unwrap(api.marks.shared.$get({ query: { bookId } }))).items ?? [];

export type SharedHighlight = Awaited<
  ReturnType<typeof fetchSharedHighlights>
>[number];

/** What others in the household share in this book. */
export const sharedHighlightsQuery = (bookId: string) =>
  queryOptions({
    queryKey: queryKeys.marks.shared(bookId),
    queryFn: () => fetchSharedHighlights(bookId),
    staleTime: 0,
  });
