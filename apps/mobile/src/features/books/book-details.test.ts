import { describe, expect, test } from "vitest";
import { isbnText, shownRows } from "./book-details.ts";

describe("the book details list", () => {
  test("omits the ISBN and genre rows when the book has neither", () => {
    const rows = shownRows([
      ["genre", null],
      ["isbn", isbnText([])],
      ["added", "1 Jan 2026"],
      ["metadata", "Manual"],
    ]);
    expect(rows.map(([label]) => label)).toEqual(["added", "metadata"]);
  });

  test("shows the ISBNs joined when the book has some", () => {
    expect(isbnText(["9783161484100", "9780306406157"])).toBe(
      "9783161484100 · 9780306406157",
    );
  });
});
