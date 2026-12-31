import { describe, expect, it } from "vitest";
import { createTouchSense, isNextTick, typedPage } from "./page-drag.ts";

describe("createTouchSense", () => {
  /** Whether the bar has the touch after each move of one finger. */
  const touch = (...moves: [dx: number, dy: number][]) => {
    const sense = createTouchSense();
    return moves.map(([dx, dy]) => sense.isSideways({ dx, dy }));
  };

  it("leaves a tap and a short slip to what is under the finger", () => {
    expect(touch([0, 0], [6.9, 0], [6.9, 6.9])).toEqual([false, false, false]);
  });

  it("takes a finger that went seven points to either side", () => {
    expect(touch([7, 2])).toEqual([true]);
    expect(touch([-7, -2])).toEqual([true]);
  });

  it("leaves a finger that goes rather up or down to the list", () => {
    expect(touch([8, 20])).toEqual([false]);
    expect(touch([-8, -8])).toEqual([false]);
  });

  it("stays with what the finger did first until the next touch", () => {
    expect(touch([2, 9], [40, 9])).toEqual([false, false]);
    expect(touch([9, 2], [9, 40])).toEqual([true, true]);

    const sense = createTouchSense();
    sense.isSideways({ dx: 0, dy: 9 });
    sense.land();
    expect(sense.isSideways({ dx: 9, dy: 0 })).toBe(true);
  });
});

describe("isNextTick", () => {
  it("comes with every fortieth of the bar since the last one", () => {
    expect(isNextTick(107, 100, 300)).toBe(false);
    expect(isNextTick(108, 100, 300)).toBe(true);
    expect(isNextTick(92, 100, 300)).toBe(true);
  });

  it("comes with every page of a short book", () => {
    expect(isNextTick(5, 4, 20)).toBe(true);
    expect(isNextTick(4, 4, 20)).toBe(false);
  });
});

describe("typedPage", () => {
  const book = { page: 130, pageCount: 300 };

  it("gives the page to save", () => {
    expect(typedPage("150", book)).toEqual({ page: 150 });
    expect(typedPage("0120", book)).toEqual({ page: 120 });
    expect(typedPage("0", book)).toEqual({ page: 0 });
  });

  it("keeps the old page for an empty field and for the same page", () => {
    expect(typedPage("", book)).toBe("unchanged");
    expect(typedPage("130", book)).toBe("unchanged");
    expect(typedPage("0", { page: 0, pageCount: 300 })).toBe("unchanged");
  });

  it("tells the last page and one beyond it", () => {
    expect(typedPage("300", book)).toBe("last");
    expect(typedPage("412", book)).toBe("beyond");
  });

  it("takes any page of a book without a page count", () => {
    expect(typedPage("412", { page: 130, pageCount: null })).toEqual({
      page: 412,
    });
  });
});
