import { beforeEach, expect, it } from "vitest";
import {
  forgetOpenedBook,
  lastLibraryFilters,
  markOpenedFromLibrary,
  rememberLibrary,
  shouldUseHistoryBack,
} from "./return-to-library";

beforeEach(() => {
  rememberLibrary({});
  forgetOpenedBook();
});

it("uses history.back only for the book opened directly from the Library", () => {
  markOpenedFromLibrary("book-a", 2);

  expect(shouldUseHistoryBack("book-a", 3)).toBe(true);
  // Navigating from Book A to Book B must not go back to Book A.
  expect(shouldUseHistoryBack("book-b", 4)).toBe(false);
  // Re-entering Book A later in the stack must not go back to Book B.
  expect(shouldUseHistoryBack("book-a", 5)).toBe(false);
});

it("falls back to bookId matching when no history index is recorded", () => {
  markOpenedFromLibrary("book-a");

  expect(shouldUseHistoryBack("book-a")).toBe(true);
  expect(shouldUseHistoryBack("book-b")).toBe(false);
});

it("does not use history.back after returning to the Library or when never opened from it", () => {
  expect(shouldUseHistoryBack("book-a", 1)).toBe(false);

  markOpenedFromLibrary("book-a", 1);
  forgetOpenedBook();
  expect(shouldUseHistoryBack("book-a", 2)).toBe(false);
});

it("remembers the last library filters", () => {
  rememberLibrary({ q: "dune", format: "ebook" });
  expect(lastLibraryFilters()).toEqual({ q: "dune", format: "ebook" });
});
