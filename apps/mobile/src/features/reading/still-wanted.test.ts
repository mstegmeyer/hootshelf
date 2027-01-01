import { type Beside, placeWanted } from "@hootshelf/core";
import { describe, expect, test } from "vitest";
import type { WantedPlace } from "../../data/wanted-places.ts";
import { heldBook } from "../books/removal.ts";
import { besideOf, moved } from "../shell/reorder.ts";
import { placeNow, stillWanted } from "./still-wanted.ts";

const wanted = (id: string) => ({ id: `read-${id}`, book: { id } });
const left = (items: ReturnType<typeof wanted>[], cleared: string[]) =>
  stillWanted(
    items,
    ({ id, status }) =>
      status === "want" && cleared.some((bookId) => id === `read-${bookId}`),
  ).map(({ book }) => book.id);

test("the books still on the list are those whose status is not being cleared", () => {
  const items = [wanted("a"), wanted("b"), wanted("c")];
  expect(left(items, ["b"])).toEqual(["a", "c"]);
});

describe("where a wanted book is", () => {
  const removed = (...bookIds: string[]) => ({
    has: (key: string) => bookIds.some((bookId) => key === heldBook(bookId)),
  });
  const study: WantedPlace = { kind: "shelf", name: "Study" };

  test("is its place in the library", () => {
    expect(placeNow("a", study, removed("b").has)).toBe(study);
  });

  test("is outside once it is being removed, unless it is borrowed", () => {
    const { has } = removed("a");
    expect(placeNow("a", study, has)).toEqual({ kind: "outside" });
    const borrowed: WantedPlace = { kind: "borrowed", name: "Marta" };
    expect(placeNow("a", borrowed, has)).toBe(borrowed);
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
    const rows = left(books.map(wanted), cleared);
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
