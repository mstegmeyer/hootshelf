import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";
import { knownBook, type LibraryItem, libraryQuery } from "./queries";

it("knows a book as the list that was loaded last shows it", () => {
  const queryClient = new QueryClient();
  const loadList = (q: string, updatedAt: number, ...titles: string[]) =>
    queryClient.setQueryData(
      libraryQuery({ q }).queryKey,
      {
        pages: [
          {
            items: titles.map(
              (title) => ({ id: title[0], title }) as LibraryItem,
            ),
            nextCursor: null,
            total: titles.length,
            filters: { q },
          },
        ],
        pageParams: [undefined],
      },
      { updatedAt },
    );
  loadList("first", 1, "Dune", "Stoner");
  loadList("last", 3, "Dune Messiah");
  loadList("between", 2, "Dun");

  expect(knownBook(queryClient, "D")?.title).toBe("Dune Messiah");
  expect(knownBook(queryClient, "S")?.title).toBe("Stoner");
  expect(knownBook(queryClient, "X")).toBeUndefined();
});
