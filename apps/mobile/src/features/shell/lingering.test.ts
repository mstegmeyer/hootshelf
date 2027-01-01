import { expect, test } from "vitest";
import { drawnRows, keepPlaces } from "./lingering-places.ts";

const key = (item: string) => item;
const shown = (...items: string[]) =>
  items.map((item) => ({ item, gone: false }));

test("a row that left keeps its place, marked as gone", () => {
  expect(keepPlaces(shown("a", "b", "c"), ["a", "c", "d"], key)).toEqual([
    { item: "a", gone: false },
    { item: "b", gone: true },
    { item: "c", gone: false },
    { item: "d", gone: false },
  ]);
});

test("the first row and several in a row stay where they were", () => {
  expect(keepPlaces(shown("a", "b", "c"), ["c"], key)).toEqual([
    { item: "a", gone: true },
    { item: "b", gone: true },
    { item: "c", gone: false },
  ]);
});

test("rows that come in while a finger is down wait", () => {
  const known = new Set(["a", "c"]);
  expect(drawnRows(["a", "b", "c"], known, key)).toEqual(["a", "c"]);
  expect(drawnRows(["b", "c"], known, key)).toEqual(["c"]);
  expect(drawnRows(["a", "b"], null, key)).toEqual(["a", "b"]);
});
