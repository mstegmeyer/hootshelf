import { describe, expect, it } from "vitest";
import { moveItem } from "./reorder";

describe("moveItem", () => {
  it("moves an item down and up without mutating the input", () => {
    const start = ["openlibrary", "googlebooks", "dnb"] as const;
    expect(moveItem(start, 0, 2)).toEqual([
      "googlebooks",
      "dnb",
      "openlibrary",
    ]);
    expect(moveItem(start, 2, 0)).toEqual([
      "dnb",
      "openlibrary",
      "googlebooks",
    ]);
    expect(start).toEqual(["openlibrary", "googlebooks", "dnb"]);
  });

  it("returns a copy unchanged when indices are equal or out of range", () => {
    const start = ["a", "b", "c"];
    expect(moveItem(start, 1, 1)).toEqual(["a", "b", "c"]);
    expect(moveItem(start, -1, 1)).toEqual(["a", "b", "c"]);
    expect(moveItem(start, 0, 5)).toEqual(["a", "b", "c"]);
  });
});
