import { afterEach, expect, it, vi } from "vitest";
import { percent, reachedPercent, todayIso } from "./queries";

afterEach(() => {
  vi.useRealTimers();
});

it("rounds progress to whole percent and stops at 100", () => {
  expect(percent(1, 3)).toBe(33);
  expect(percent(2, 3)).toBe(67);
  expect(percent(412, 400)).toBe(100);
});

it("gives the reader's date, not the UTC one", () => {
  vi.useFakeTimers({ now: new Date(2026, 0, 1, 0, 30) });

  expect(todayIso()).toBe("2026-01-01");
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
  expect(
    reachedPercent({ page: null, time: 5 }, { pageCount: 400, duration: null }),
  ).toBeNull();
  expect(reachedPercent({ page: null, time: null }, totals)).toBeNull();
});
