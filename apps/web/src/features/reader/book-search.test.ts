import { describe, expect, test } from "vitest";
import { excerptOf } from "./book-search";

describe("excerptOf", () => {
  test("takes the text around the match, on one line", () => {
    const text = "\n  The quick\n  brown fox jumps.  \n";
    const from = text.indexOf("brown");
    expect(excerptOf(text, from, from + 5)).toEqual({
      before: "The quick ",
      match: "brown",
      after: " fox jumps.",
    });
  });

  test("cuts a long text on both sides and marks the cut before", () => {
    const text = `${"a".repeat(100)}needle${"b".repeat(200)}`;
    const { before, after } = excerptOf(text, 100, 106);
    expect(before).toBe(`…${"a".repeat(60)}`);
    expect(after).toBe("b".repeat(120));
  });
});
