import { describe, expect, it } from "vitest";
import { isNextTick, isSidewaysDrag, typedPage } from "./page-drag.ts";

describe("isSidewaysDrag", () => {
  it("leaves a tap and a short slip to what is under the finger", () => {
    expect(isSidewaysDrag({ dx: 0, dy: 0 })).toBe(false);
    expect(isSidewaysDrag({ dx: 6.9, dy: 0 })).toBe(false);
  });

  it("takes a finger that went seven points to either side", () => {
    expect(isSidewaysDrag({ dx: 7, dy: 2 })).toBe(true);
    expect(isSidewaysDrag({ dx: -7, dy: -2 })).toBe(true);
  });

  it("leaves a finger that goes rather up or down to the list", () => {
    expect(isSidewaysDrag({ dx: 8, dy: 20 })).toBe(false);
    expect(isSidewaysDrag({ dx: -8, dy: -8 })).toBe(false);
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
