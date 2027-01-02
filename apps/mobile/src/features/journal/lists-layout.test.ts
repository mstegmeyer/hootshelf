import { describe, expect, test } from "vitest";
import { coverCell, wantedRow } from "./lists-layout.ts";

/** An iPhone's width without the page's margins. */
const room = 343;

describe("a cell of a row of covers", () => {
  test("is as wide as its cover up to text size 1.6", () => {
    expect(coverCell(1, room)).toEqual({ width: 92, cover: 92 });
    expect(coverCell(1.6, room)).toEqual({ width: 147, cover: 147 });
  });

  test("does not shrink with small text", () => {
    expect(coverCell(0.8, room)).toEqual({ width: 92, cover: 92 });
  });

  test.each([1, 1.35, 1.8, 2.1, 2.6, 3.1])(
    "has room for the longest finish date at text size %s",
    (fontScale) => {
      // "28. Sept. 2026" in the size of the line below a title.
      expect(coverCell(fontScale, room).width).toBeGreaterThanOrEqual(
        91.5 * fontScale,
      );
    },
  );

  test("grows on beside a cover that stays", () => {
    expect(coverCell(2.5, room)).toEqual({ width: 230, cover: 147 });
  });

  test("is never wider than the page", () => {
    expect(coverCell(3.1, 240)).toEqual({ width: 240, cover: 147 });
    expect(coverCell(3.1, 120)).toEqual({ width: 120, cover: 120 });
  });
});

describe("a row of the books to read", () => {
  test("has the place beside the authors", () => {
    expect(wantedRow(1)).toEqual({ height: 76, placeBelow: false });
    expect(wantedRow(0.8)).toEqual({ height: 76, placeBelow: false });
    expect(wantedRow(1.2)).toEqual({ height: 92, placeBelow: false });
  });

  test("has two lines more for the place with large text", () => {
    expect(wantedRow(1.25)).toEqual({ height: 140, placeBelow: true });
    expect(wantedRow(3)).toEqual({ height: 336, placeBelow: true });
  });
});
