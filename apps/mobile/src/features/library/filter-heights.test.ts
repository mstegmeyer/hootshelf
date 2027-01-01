import { expect, it } from "vitest";
import { filterHeights, shownShare } from "./filter-heights.ts";

it("shows part of the sheet where it rests lower", () => {
  expect(filterHeights).toEqual([0.7, 1]);
  expect(shownShare({ index: 0, stable: true })).toBe(0.7);
  expect(shownShare({ index: 1, stable: true })).toBe(1);
});

it("is ready for the full height while the sheet moves", () => {
  expect(shownShare({ index: 0, stable: false })).toBe(1);
  expect(shownShare({ index: 1, stable: false })).toBe(1);
});

it("keeps its full layout while the sheet leaves", () => {
  expect(shownShare({ index: -1, stable: true })).toBe(1);
});
