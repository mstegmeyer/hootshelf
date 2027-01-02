import { expect, test } from "vitest";
import { previewCards } from "./preview-cards.ts";

const wish = (id: string, title: string) => ({
  id: `reading-${id}`,
  book: {
    id,
    title,
    authors: ["Frank Herbert"],
    thumbnailUrl: `/covers/${id}`,
    isbns: ["9780000000000"],
    isOwned: false,
  },
  mark: "taken",
});

test("a card has the cover, title and authors, and nothing of who takes it", () => {
  expect(previewCards([wish("b", "Dune")])).toStrictEqual([
    {
      id: "b",
      title: "Dune",
      authors: ["Frank Herbert"],
      thumbnailUrl: "/covers/b",
    },
  ]);
});

test("the cards keep the order of the list", () => {
  const cards = previewCards([wish("2", "Zorba"), wish("1", "Anna")]);
  expect(cards.map((card) => card.title)).toEqual(["Zorba", "Anna"]);
});
