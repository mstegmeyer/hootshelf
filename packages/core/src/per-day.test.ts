import { expect, it } from "vitest";
import { isLessThanOne } from "./per-day.ts";

const minute = 60_000;

it("shows nothing special when nothing was read", () => {
  expect(isLessThanOne(0, 0, 1)).toBe(false);
  expect(isLessThanOne(0, 0, minute)).toBe(false);
});

it("flags a total above zero whose daily average rounds below one unit", () => {
  // 6 minutes over 348 days: 1 034 ms a day, which is 0 whole minutes.
  expect(isLessThanOne(6 * minute, 1034, minute)).toBe(true);
  // 3 pages over 348 days rounds to 0 pages a day.
  expect(isLessThanOne(3, 0, 1)).toBe(true);
});

it("leaves an average of one unit or more alone", () => {
  expect(isLessThanOne(18 * 348, 18, 1)).toBe(false);
  expect(isLessThanOne(60 * minute, minute, minute)).toBe(false);
});
