import { describe, expect, it } from "vitest";
import { coverTitleScale, minCoverTitleScale } from "./cover-title.ts";

describe("coverTitleScale", () => {
  it("keeps full size without a widest word", () => {
    expect(coverTitleScale(undefined, 80)).toBe(1);
    expect(coverTitleScale(0, 80)).toBe(1);
  });

  it("keeps full size when the widest word fits", () => {
    expect(coverTitleScale(80, 80)).toBe(1);
    expect(coverTitleScale(50, 80)).toBe(1);
  });

  it("shrinks to fit the widest word", () => {
    expect(coverTitleScale(100, 80)).toBe(0.8);
  });

  it("never goes below the floor", () => {
    expect(coverTitleScale(1000, 80)).toBe(minCoverTitleScale);
  });

  it("keeps full size when there is no room to measure against", () => {
    expect(coverTitleScale(100, 0)).toBe(1);
    expect(coverTitleScale(100, -4)).toBe(1);
  });
});
