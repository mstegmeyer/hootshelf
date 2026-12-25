import { describe, expect, test } from "vitest";
import { sliderScale } from "./slider-scale";

describe("sliderScale", () => {
  test("every page maps to a place on that page", () => {
    const scale = sliderScale(320);
    for (let page = scale.min; page <= scale.max; page++) {
      expect(scale.valueAt(scale.fractionOf(page))).toBe(page);
    }
  });

  test("a key moves a hundredth of the book, a page at least", () => {
    expect(sliderScale(896).keyStep).toBe(9);
    expect(sliderScale(40).keyStep).toBe(1);
    expect(sliderScale(null).keyStep).toBe(1);
  });

  test("goes by percent without a page count", () => {
    const scale = sliderScale(null);
    expect([scale.min, scale.max]).toEqual([0, 100]);
    expect(scale.valueAt(scale.fractionOf(37))).toBe(37);
  });
});
