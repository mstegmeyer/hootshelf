import { type Beside, placeWanted } from "@hootshelf/core";
import { describe, expect, test } from "vitest";
import { heldBook } from "../books/removal.ts";
import { besideOf, moved } from "../shell/reorder.ts";
import { stillWanted } from "./still-wanted.ts";

const wanted = (id: string, borrowedFrom: string | null = null) => ({
  id: `read-${id}`,
  book: { id },
  borrowedFrom,
});
const left = (
  items: ReturnType<typeof wanted>[],
  reach: "within" | "wishlist",
  { cleared = [], removed = [] }: { cleared?: string[]; removed?: string[] },
) =>
  stillWanted(items, reach, {
    isCleared: ({ id, status }) =>
      status === "want" && cleared.some((bookId) => id === `read-${bookId}`),
    has: (key) => removed.some((bookId) => key === heldBook(bookId)),
  }).map(({ book }) => book.id);

describe("the books still on the list", () => {
  test("are those whose status is not being cleared", () => {
    const items = [wanted("a"), wanted("b"), wanted("c")];
    expect(left(items, "within", { cleared: ["b"] })).toEqual(["a", "c"]);
    expect(left(items, "wishlist", { cleared: ["b"] })).toEqual(["a", "c"]);
  });

  test("are without a removed one within reach, unless it is borrowed", () => {
    const items = [wanted("a"), wanted("b", "Tom"), wanted("c")];
    const removed = ["a", "b"];
    expect(left(items, "within", { removed })).toEqual(["b", "c"]);
    expect(left(items, "wishlist", { removed })).toEqual(["a", "b", "c"]);
  });
});

/** The list as the server has it after a move. */
function placed(list: string[], bookId: string, beside: Beside) {
  const rows = list.map((id, index) => ({ id, bookId: id, order: -index }));
  const order = new Map(
    [...rows, ...(placeWanted(rows, bookId, beside) ?? [])].map((row) => [
      row.id,
      row.order,
    ]),
  );
  return [...order].sort((x, y) => y[1] - x[1]).map(([id]) => id);
}

test("a move leads to the order on screen, past whichever books are being cleared", () => {
  const books = ["a", "b", "c", "d", "e"];
  for (let set = 0; set < 2 ** books.length; set++) {
    const cleared = books.filter((_, index) => set & (1 << index));
    const isLeft = (id: string) => !cleared.includes(id);
    const rows = left(
      books.map((id) => wanted(id)),
      "within",
      { cleared },
    );
    for (const [from, id] of rows.entries()) {
      for (const to of rows.keys()) {
        const beside = besideOf(rows, from, to);
        if (!beside) continue;
        // The server still has the cleared books, or has just lost them.
        for (const list of [books, books.filter(isLeft)]) {
          expect(
            placed(list, id, beside).filter(isLeft),
            `${id} from ${from} to ${to} without ${cleared}`,
          ).toEqual(moved(rows, from, to));
        }
      }
    }
  }
});
