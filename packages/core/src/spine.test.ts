import { describe, expect, it } from "vitest";
import { bookThickness, spineSize } from "./spine.ts";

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

describe("spineSize", () => {
  const sizeOf = (book: Partial<Parameters<typeof spineSize>[0]>) =>
    spineSize({ id: "dune", pageCount: null, duration: null, ...book });

  it("is as wide as the book is thick, between the narrowest and the widest", () => {
    expect(sizeOf({ pageCount: 14 }).width).toBe(24);
    expect(sizeOf({ pageCount: 420 }).width).toBe(30);
    expect(sizeOf({ pageCount: 896 }).width).toBe(64);
    expect(sizeOf({ pageCount: 2000 }).width).toBe(64);
  });

  it("is narrower for two hours of audio than for ten", () => {
    const heard = (hours: number) =>
      sizeOf({ format: "audiobook", duration: hours * 60 * minute }).width;
    expect(heard(2)).toBeLessThan(heard(10));
  });

  it("goes by how the book was read where that is known", () => {
    const book = { pageCount: 700, duration: 600 * minute };
    expect(sizeOf(book).width).toBe(50);
    expect(sizeOf({ ...book, format: "print" }).width).toBe(50);
    expect(sizeOf({ ...book, format: "audiobook" }).width).toBe(27);
  });

  it("has one of seven heights, always the same for the same book", () => {
    expect(sizeOf({ pageCount: 100 }).height).toBe(
      sizeOf({ pageCount: 900 }).height,
    );
    const heights = Array.from({ length: 200 }, (_, n) =>
      sizeOf({ id: `book ${n}` }),
    ).map(({ height }) => height);
    expect([...new Set(heights)].sort()).toEqual([
      156, 165, 174, 183, 192, 201, 210,
    ]);
  });
});
