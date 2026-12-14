import { describe, expect, it } from "vitest";
import { beyondEnd, canSaveProgress } from "./progress-form.ts";

describe("beyondEnd", () => {
  it("is past the end only for a time greater than the duration", () => {
    expect(beyondEnd(null, 1000)).toBe(false);
    expect(beyondEnd(1000, 1000)).toBe(false);
    expect(beyondEnd(1001, 1000)).toBe(true);
  });
});

describe("canSaveProgress", () => {
  it("saves any page typed", () => {
    expect(canSaveProgress({ inTime: false, page: "450" })).toBe(true);
    expect(canSaveProgress({ inTime: false, page: "" })).toBe(false);
  });

  it("saves a time within the book", () => {
    const duration = 3_600_000;
    expect(canSaveProgress({ inTime: true, time: 0, duration })).toBe(true);
    expect(canSaveProgress({ inTime: true, time: duration, duration })).toBe(
      true,
    );
    expect(canSaveProgress({ inTime: true, time: null, duration })).toBe(false);
    expect(
      canSaveProgress({ inTime: true, time: duration + 1, duration }),
    ).toBe(false);
  });
});
