import { describe, expect, test } from "vitest";
import { sliderScale } from "./slider-scale";

describe("sliderScale", () => {
  test("every page maps to a place on that page", () => {
    const scale = sliderScale(320);
    for (let page = scale.min; page <= scale.max; page++) {
      expect(scale.valueAt(scale.fractionOf(page))).toBe(page);
    }
  });

  test("goes by percent without a page count", () => {
    const scale = sliderScale(null);
    expect([scale.min, scale.max]).toEqual([0, 100]);
    expect(scale.valueAt(scale.fractionOf(37))).toBe(37);
  });
});
