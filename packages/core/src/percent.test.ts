import { expect, it } from "vitest";
import { percent, reachedPercent } from "./percent.ts";

it("rounds progress to whole percent and stops at 100", () => {
  expect(percent(1, 3)).toBe(33);
  expect(percent(2, 3)).toBe(67);
  expect(percent(412, 400)).toBe(100);
});

it("gives the percent of the page or the time reached", () => {
  const totals = { pageCount: 400, duration: 36_000_000 };
  expect(
    reachedPercent(
      { page: 120, time: null },
      { pageCount: 400, duration: null },
    ),
  ).toBe(30);
  expect(reachedPercent({ page: null, time: 21_600_000 }, totals)).toBe(60);
  expect(reachedPercent({ page: 412, time: null }, totals)).toBe(100);
  expect(
    reachedPercent({ page: null, time: 5 }, { pageCount: 400, duration: null }),
  ).toBeNull();
  expect(reachedPercent({ page: null, time: null }, totals)).toBeNull();
});

it("measures a page without a page count by the time", () => {
  expect(
    reachedPercent(
      { page: 5, time: 18_000_000 },
      { pageCount: null, duration: 36_000_000 },
    ),
  ).toBe(50);
});
