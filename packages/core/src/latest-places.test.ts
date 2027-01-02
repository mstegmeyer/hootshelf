import { describe, expect, it } from "vitest";
import { latestPlaces } from "./latest-places.ts";

describe("latestPlaces", () => {
  it("puts the chosen place first", () => {
    expect(latestPlaces(["a", "b"], "c")).toEqual(["c", "a", "b"]);
  });

  it("keeps a place that is chosen again only once", () => {
    expect(latestPlaces(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
  });

  it("drops the oldest for a fourth", () => {
    expect(latestPlaces(["a", "b", "c"], "d")).toEqual(["d", "a", "b"]);
  });

  it("changes nothing for a book without a place", () => {
    expect(latestPlaces(["a", "b", "c"], null)).toEqual(["a", "b", "c"]);
  });
});
