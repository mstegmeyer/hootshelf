import { expect, it } from "vitest";
import { perDayDisplay } from "./per-day.ts";

const minute = 60_000;

it("shows no per-day note when the total is 0", () => {
  expect(perDayDisplay(0, 0, 1)).toBe("none");
  expect(perDayDisplay(0, 0, minute)).toBe("none");
});

it("shows less than one when 6 minutes over 348 days rounds to 0 minutes", () => {
  // 360 000 ms / 348 days = 1 034 ms a day, which is 0 whole minutes.
  expect(perDayDisplay(6 * minute, 1034, minute)).toBe("underOne");
  // 3 pages over 348 days rounds to 0 pages a day.
  expect(perDayDisplay(3, 0, 1)).toBe("underOne");
});

it("shows the average when it is one unit or more", () => {
  expect(perDayDisplay(18 * 348, 18, 1)).toBe("value");
  expect(perDayDisplay(60 * minute, minute, minute)).toBe("value");
});
