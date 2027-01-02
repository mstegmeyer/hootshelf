import { describe, expect, it } from "vitest";
import { movedBeside, moveItem } from "./reorder";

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

describe("movedBeside", () => {
  it("puts an item before or after another", () => {
    expect(movedBeside(["a", "b", "c"], "c", { before: "a" })).toEqual([
      "c",
      "a",
      "b",
    ]);
    expect(movedBeside(["a", "b", "c"], "a", { after: "b" })).toEqual([
      "b",
      "a",
      "c",
    ]);
  });

  it("changes nothing beside itself or an unknown one", () => {
    expect(movedBeside(["a", "b"], "a", { before: "a" })).toEqual(["a", "b"]);
    expect(movedBeside(["a", "b"], "a", { after: "x" })).toEqual(["a", "b"]);
  });
});
