import { describe, expect, it } from "vitest";
import { placeOf, skipBack, skipForward, timeOfPlace } from "./player-rules.ts";

describe("skips", () => {
  it("go back 15 seconds and forward 30", () => {
    expect([skipBack, skipForward]).toEqual([15_000, 30_000]);
  });
});

describe("placeOf", () => {
  it("keeps the time as text and the share of the book", () => {
    expect(placeOf(2500, 5000)).toEqual({ locator: "2500", fraction: 0.5 });
  });
  it("names the place in whole milliseconds, which it can read back", () => {
    const place = placeOf(2500.7, 5000);
    expect(place.locator).toBe("2501");
    expect(timeOfPlace(place)).toBe(2501);
  });
  it("never goes above 1 or below 0, and survives an empty book", () => {
    expect(placeOf(9000, 5000).fraction).toBe(1);
    expect(placeOf(-5, 5000).fraction).toBe(0);
    expect(placeOf(10, 0).fraction).toBe(0);
  });
});

describe("timeOfPlace", () => {
  it("reads a whole number of milliseconds", () => {
    expect(timeOfPlace({ locator: "2500" })).toBe(2500);
    expect(timeOfPlace({ locator: "0" })).toBe(0);
  });
  it("reads anything else, and no position, as null", () => {
    expect(timeOfPlace(null)).toBeNull();
    expect(timeOfPlace({ locator: "" })).toBeNull();
    expect(timeOfPlace({ locator: "12.5" })).toBeNull();
    expect(timeOfPlace({ locator: "-3" })).toBeNull();
    expect(
      timeOfPlace({ locator: "epubcfi(/6/4[chap01ref]!/4/2/1:0)" }),
    ).toBeNull();
    expect(
      timeOfPlace({ locator: '{"href":"c1.xhtml","progression":0.4}' }),
    ).toBeNull();
  });
});
