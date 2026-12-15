import { describe, expect, test } from "vitest";
import { facetOf, listedOptions, offersChoice } from "./facets.ts";

const values = [{ value: "b" }, { value: "a" }, { value: "c" }];
const facet = facetOf(3, [
  ["b", 1],
  ["a", 3],
  ["c", 0],
]);

describe("facets", () => {
  test("keeps only values with books, ordered by value", () => {
    expect(facet).toEqual({
      any: 3,
      options: [
        { value: "a", count: 3 },
        { value: "b", count: 1 },
      ],
    });
  });

  test("lists in the given order, with the selected value even without books", () => {
    expect(listedOptions(values, facet, undefined)).toEqual([
      { value: "b", count: 1 },
      { value: "a", count: 3 },
    ]);
    expect(listedOptions(values, facet, "c")).toContainEqual({
      value: "c",
      count: 0,
    });
    expect(listedOptions(values, undefined, undefined)).toEqual([]);
  });

  test("offers a choice only when something would narrow or it is set", () => {
    expect(offersChoice(facet, undefined)).toBe(true);
    const same = facetOf(3, [["a", 3]]);
    expect(offersChoice(same, undefined)).toBe(false);
    expect(offersChoice(same, "a")).toBe(true);
    expect(offersChoice(undefined, undefined)).toBe(false);
  });
});
