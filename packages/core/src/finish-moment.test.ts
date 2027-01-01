import { describe, expect, test } from "vitest";
import { momentTexts } from "./finish-moment.ts";

describe("momentTexts", () => {
  test.each([
    [16, { kind: "over", books: 1 }],
    [20, { kind: "left", books: 3 }],
    [17, { kind: "reached" }],
  ])("17 books of a goal of %i", (goal, line) => {
    expect(momentTexts({ books: 17, goal, dated: true })).toEqual({
      count: 17,
      goal: line,
    });
  });

  test("without a goal there is only the count", () => {
    expect(momentTexts({ books: 17, goal: null, dated: true })).toEqual({
      count: 17,
      goal: null,
    });
  });

  test("a book without a day counts for no year", () => {
    expect(momentTexts({ books: 17, goal: 20, dated: false })).toBeNull();
  });
});
