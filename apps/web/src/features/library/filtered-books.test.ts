import { facetOf } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import { fittingCount, leftOut, narrows } from "./filtered-books";

describe("narrows", () => {
  it("is true while the filters only take books away", () => {
    expect(narrows({}, {})).toBe(true);
    expect(narrows({}, { format: "ebook" })).toBe(true);
    expect(
      narrows(
        { q: "dune", genre: "g1" },
        { q: "dune", genre: "g1", series: "s1" },
      ),
    ).toBe(true);
  });

  it("is false when books come back or stand in another order", () => {
    expect(narrows({ format: "ebook" }, {})).toBe(false);
    expect(narrows({ format: "ebook" }, { format: "print" })).toBe(false);
    expect(narrows({ q: "dune" }, { q: "momo" })).toBe(false);
    expect(narrows({}, { sort: "title" })).toBe(false);
  });
});

describe("leftOut", () => {
  const inSight = ["a", "b", "c", "d"];

  it("leaves out what a whole answer does not have", () => {
    expect(leftOut(inSight, { ids: ["b", "d"], isWhole: true })).toEqual({
      out: new Set(["a", "c"]),
      isKnown: true,
    });
  });

  it("says nothing of the books after the last one of a part", () => {
    expect(
      leftOut(inSight, { ids: ["b"], isWhole: false, inOrder: true }),
    ).toEqual({ out: new Set(["a"]), isKnown: false });
  });

  it("knows all in sight when the part goes further", () => {
    expect(
      leftOut(inSight, { ids: ["b", "x"], isWhole: false, inOrder: true }),
    ).toEqual({ out: new Set(["a", "c", "d"]), isKnown: true });
  });

  it("waits for the whole answer when it comes in another order", () => {
    expect(
      leftOut(inSight, { ids: ["b", "x"], isWhole: false, inOrder: false }),
    ).toEqual({ out: new Set(), isKnown: false });
  });
});

describe("fittingCount", () => {
  const facet = facetOf(9, [["ebook", 4]]);
  const facets = {
    location: facetOf(12, []),
    reading: facet,
    format: facet,
    genre: facet,
    series: facet,
    narrator: facet,
  };

  it("is the count of a chosen value, or of all without a filter", () => {
    expect(fittingCount({ format: "ebook" }, facets)).toBe(4);
    expect(fittingCount({ q: "dune" }, facets)).toBe(12);
  });

  it("is 0 for a value that no book has, such as a deleted genre", () => {
    expect(fittingCount({ genre: "gone" }, facets)).toBe(0);
  });
});
