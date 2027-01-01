import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { leftOut, narrows } from "./filtered-books";
import { libraryQuery } from "./queries";
import type { LibraryFilters } from "./search";

const isSame = (a: LibraryFilters, b: LibraryFilters) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The library's books while its filters change. The list in sight stays until
 * the next one is there. While someone is `choosing` filters that only take
 * books away it stays longer: those that do not fit are `out` but keep their
 * place, and go once the choice is made.
 */
export function useFilteredBooks(filters: LibraryFilters, choosing: boolean) {
  const [kept, setKept] = useState(filters);
  const stays = choosing && narrows(kept, filters);
  if (!stays && !isSame(kept, filters)) setKept(filters);

  const answer = useInfiniteQuery({
    ...libraryQuery(filters),
    placeholderData: keepPreviousData,
  });
  const list = useInfiniteQuery({
    ...libraryQuery(stays ? kept : filters),
    placeholderData: keepPreviousData,
  });

  const pages = list.data?.pages ?? [];
  const fitting = answer.data?.pages ?? [];
  const shown = pages[0]?.filters;
  const asked = fitting[0]?.filters;
  const isBehind = Boolean(shown && asked && !isSame(shown, asked));
  const ids = pages.flatMap((page) => page.items.map((item) => item.id));
  const { out, isKnown } = leftOut(ids, {
    ids: isBehind
      ? fitting.flatMap((page) => page.items.map((item) => item.id))
      : ids,
    isWhole: !isBehind || !fitting.at(-1)?.nextCursor,
    inOrder: shown?.series === asked?.series,
  });

  const { hasNextPage, isFetching, isError, fetchNextPage } = answer;
  const isMissing = !isKnown && !answer.isPlaceholderData;
  useEffect(() => {
    if (isMissing && hasNextPage && !isFetching && !isError) {
      void fetchNextPage();
    }
  }, [isMissing, hasNextPage, isFetching, isError, fetchNextPage]);

  return { answer, list, out };
}
