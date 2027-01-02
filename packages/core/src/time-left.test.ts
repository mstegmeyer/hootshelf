import { describe, expect, it } from "vitest";
import { timeLeft } from "./time-left.ts";

describe("timeLeft", () => {
  it("is the listening that the rest of a book takes at a speed", () => {
    expect(timeLeft(3_600_000, 1.25)).toBe(2_880_000);
    expect(timeLeft(3_600_000, 0.5)).toBe(7_200_000);
  });
});
