import { describe, expect, it } from "vitest";
import { isNewerPlace, placeBody } from "./tracking";

describe("placeBody", () => {
  it("describes the place as a time and a share of the book", () => {
    expect(placeBody(2500, 5000, 7)).toEqual({
      locator: "2500",
      fraction: 0.5,
      reachedAt: 7,
    });
  });

  it("names the place in whole milliseconds", () => {
    expect(placeBody(2500.7, 5000, 7).locator).toBe("2501");
  });

  it("never goes above the whole book", () => {
    expect(placeBody(9000, 5000, 7).fraction).toBe(1);
  });

  it("has no share of a book without length", () => {
    expect(placeBody(0, 0, 7).fraction).toBe(0);
  });
});

describe("isNewerPlace", () => {
  const own = { time: 500, reachedAt: 2000, sent: true, revision: 7 };

  it("goes by the revision, not by the devices' clocks", () => {
    expect(isNewerPlace({ revision: 8, reachedAt: 1000 }, own)).toBe(true);
    expect(isNewerPlace({ revision: 7, reachedAt: 9000 }, own)).toBe(false);
  });

  it("takes the later one when the own place never reached the server", () => {
    const unsent = { ...own, sent: false };
    expect(isNewerPlace({ revision: 8, reachedAt: 1000 }, unsent)).toBe(false);
    expect(isNewerPlace({ revision: 8, reachedAt: 3000 }, unsent)).toBe(true);
  });
});
