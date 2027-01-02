import { describe, expect, it } from "vitest";
import { type Beside, placeWanted, type Wanted } from "./want-order.ts";

const list = [
  { id: "a", bookId: "A", order: 3000 },
  { id: "b", bookId: "B", order: 2000 },
  { id: "c", bookId: "C", order: 1000 },
];

/** The list as it reads once the rows are written. */
function placed(before: readonly Wanted[], bookId: string, beside: Beside) {
  const written = new Map(
    placeWanted(before, bookId, beside)?.map((row) => [row.id, row.order]),
  );
  return before
    .map((row) => ({ ...row, order: written.get(row.id) ?? row.order }))
    .sort((x, y) => y.order - x.order);
}

describe("placeWanted", () => {
  it("puts a book between two others, on top and at the end", () => {
    expect(placeWanted(list, "C", { before: "B" })).toEqual([
      { id: "c", order: 2500 },
    ]);
    expect(placeWanted(list, "C", { before: "A" })).toEqual([
      { id: "c", order: 3001 },
    ]);
    expect(placeWanted(list, "A", { after: "C" })).toEqual([
      { id: "a", order: 999 },
    ]);
    expect(placeWanted(list, "A", { after: "B" })).toEqual([
      { id: "a", order: 1500 },
    ]);
  });

  it("writes nothing for a book that stands there already", () => {
    expect(placeWanted(list, "B", { after: "A" })).toEqual([]);
    expect(placeWanted(list, "B", { before: "C" })).toEqual([]);
    expect(placeWanted(list, "B", { before: "B" })).toEqual([]);
  });

  it("knows no place when either book is not on the list", () => {
    expect(placeWanted(list, "B", { before: "X" })).toBeNull();
    expect(placeWanted(list, "X", { after: "B" })).toBeNull();
    expect(placeWanted(list, "X", { after: "X" })).toBeNull();
  });

  it("spreads the list when two neighbours leave no room, and stays below newer books", () => {
    const same = list.map((row) => ({ ...row, order: 1000 }));
    const written = placeWanted(same, "C", { before: "B" }) ?? [];
    const order = new Map(
      [...same, ...written].map((row) => [row.id, row.order]),
    );
    const ids = [...order].sort((x, y) => y[1] - x[1]).map(([id]) => id);
    expect(ids).toEqual(["a", "c", "b"]);
    expect(Math.max(...order.values())).toBeLessThanOrEqual(1000);
  });

  it("leaves the books alone that stand below the room it made", () => {
    const crowded = [
      ...["a", "b", "c"].map((id) => ({ id, bookId: id, order: 1000 })),
      { id: "d", bookId: "d", order: 500 },
      { id: "e", bookId: "e", order: 400 },
    ];
    expect(placeWanted(crowded, "e", { after: "a" })).toEqual([
      { id: "e", order: 999 },
      { id: "b", order: 998 },
      { id: "c", order: 997 },
    ]);
  });

  it("keeps the order however often books are put into the same gap", () => {
    const day = Date.parse("2026-12-31T12:00:00Z");
    let books: Wanted[] = ["a", "b", "c", "d"].map((id, i) => ({
      id,
      bookId: id,
      order: day - i * 1000,
    }));
    for (let i = 0; i < 200; i++) {
      const [, second, third] = books.map((row) => row.bookId);
      books = placed(books, third ?? "", { before: second ?? "" });
      expect(books.map((row) => row.bookId).slice(0, 3)).toEqual([
        "a",
        third,
        second,
      ]);
      expect(new Set(books.map((row) => row.order)).size).toBe(4);
      expect(books[0]?.order).toBe(day);
    }
  });
});
