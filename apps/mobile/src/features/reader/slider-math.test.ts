import { describe, expect, it } from "vitest";
import { thumbGrip, valueAt } from "./slider-math.ts";

const range = { min: 0, max: 1 };

describe("thumbGrip", () => {
  it("measures a touch beside the thumb's centre", () => {
    expect(thumbGrip(151, 0, 300, 0.5, range)).toBe(1);
  });

  it("ignores a touch away from the thumb", () => {
    expect(thumbGrip(200, 0, 300, 0.5, range)).toBeNull();
  });

  it("keeps the value of a grip without travel", () => {
    const grip = thumbGrip(151, 0, 300, 0.5, range) ?? 0;
    expect(valueAt(151 - grip, 0, 300, range)).toBe(0.5);
  });

  it("moves by the finger's travel", () => {
    const grip = thumbGrip(151, 0, 300, 0.5, range) ?? 0;
    expect(valueAt(181 - grip, 0, 300, range)).toBeCloseTo(0.6);
  });
});
