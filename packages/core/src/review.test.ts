import { describe, expect, it } from "vitest";
import { averageRating, firstLine } from "./review.ts";

describe("averageRating", () => {
  it("is null without a rating", () => {
    expect(averageRating([])).toBeNull();
    expect(averageRating([null, null])).toBeNull();
  });

  it("averages the given ratings to one decimal, leaving unrated ones out", () => {
    expect(averageRating([4])).toBe(4);
    expect(averageRating([5, null, 4])).toBe(4.5);
    expect(averageRating([5, 4, 4])).toBe(4.3);
    expect(averageRating([1, 2, 2])).toBe(1.7);
  });
});

describe("firstLine", () => {
  it("is the first line with text, trimmed", () => {
    expect(firstLine("Loved it.\nSecond line.")).toBe("Loved it.");
    expect(firstLine("\n  \n  Worms!  \nMore")).toBe("Worms!");
    expect(firstLine("One line")).toBe("One line");
    expect(firstLine("  \n ")).toBe("");
  });
});
