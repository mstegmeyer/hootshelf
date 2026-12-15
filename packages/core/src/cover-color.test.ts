import { expect, it } from "vitest";
import { coverColorIndex } from "./cover-color.ts";

it("gives the same index for the same seed, within the size", () => {
  expect(coverColorIndex("book-1", 16)).toBe(coverColorIndex("book-1", 16));
  for (const seed of ["", "a", "book-1", "ünï", "x".repeat(200)]) {
    const index = coverColorIndex(seed, 16);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(16);
  }
});

it("keeps the numbers the apps have always used", () => {
  expect(coverColorIndex("", 16)).toBe(0);
  expect(coverColorIndex("a", 16)).toBe(97 % 16);
  expect(coverColorIndex("ab", 16)).toBe((97 * 31 + 98) % 16);
});
