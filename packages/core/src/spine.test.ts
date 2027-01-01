import { describe, expect, it } from "vitest";
import { bookThickness } from "./spine.ts";

const minute = 60_000;

describe("bookThickness", () => {
  it("is the number of pages", () => {
    expect(
      bookThickness({ format: "print", pageCount: 896, duration: null }),
    ).toBe(896);
    expect(
      bookThickness({
        format: "ebook",
        pageCount: 320,
        duration: 600 * minute,
      }),
    ).toBe(320);
    expect(
      bookThickness({ format: null, pageCount: 320, duration: 600 * minute }),
    ).toBe(320);
  });

  it("is the length of an audiobook, whatever its page count says", () => {
    expect(
      bookThickness({
        format: "audiobook",
        pageCount: 300,
        duration: 600 * minute,
      }),
    ).toBe(372);
  });

  it("takes the other measure where the book has only that", () => {
    expect(
      bookThickness({ format: "audiobook", pageCount: 300, duration: null }),
    ).toBe(300);
    expect(
      bookThickness({
        format: "print",
        pageCount: null,
        duration: 600 * minute,
      }),
    ).toBe(372);
  });

  it("is that of an ordinary book without any length", () => {
    for (const format of ["print", "ebook", "audiobook", null] as const) {
      expect(bookThickness({ format, pageCount: null, duration: null })).toBe(
        180,
      );
    }
  });
});
