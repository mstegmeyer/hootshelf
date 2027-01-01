import { expect, test } from "vitest";
import { asHeld, putFirst } from "./held-order.ts";

const card = (id: string, daysLate = 0) => ({ loan: { id }, daysLate });

test("while a day is chosen the cards keep their order and the held one its lateness", () => {
  const held = {
    box: "today" as const,
    loanId: "a",
    daysLate: 3,
    order: ["a", "b", "c"],
  };
  expect(asHeld([card("b"), card("c"), card("a"), card("d")], held)).toEqual([
    card("a", 3),
    card("b"),
    card("c"),
    card("d"),
  ]);
});

test("without a held card the list is left as it is", () => {
  const cards = [card("b"), card("a")];
  expect(asHeld(cards, null)).toBe(cards);
});

test("the card a page was opened for comes first", () => {
  const cards = [card("a"), card("b"), card("c")];
  expect(putFirst(cards, "c")).toEqual([card("c"), card("a"), card("b")]);
  expect(putFirst(cards, undefined)).toEqual(cards);
});
