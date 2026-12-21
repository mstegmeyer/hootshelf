import { describe, expect, it } from "vitest";
import { finishesBook } from "./last-page.ts";

describe("finishesBook", () => {
  it("finishes on the last page", () => {
    expect(finishesBook(300, 300)).toBe(true);
  });

  it("does not finish before the last page", () => {
    expect(finishesBook(299, 300)).toBe(false);
    expect(finishesBook(0, 300)).toBe(false);
  });

  it("does not finish without a page or a page count", () => {
    expect(finishesBook(undefined, 300)).toBe(false);
    expect(finishesBook(null, 300)).toBe(false);
    expect(finishesBook(300, null)).toBe(false);
    expect(finishesBook(300, undefined)).toBe(false);
  });
});
