import { afterEach, expect, it, vi } from "vitest";
import { fromIsoDate, todayIso, toIsoDate } from "./dates.ts";

afterEach(() => {
  vi.useRealTimers();
});

it("formats a local date as YYYY-MM-DD", () => {
  expect(toIsoDate(new Date(2026, 0, 1, 0, 30))).toBe("2026-01-01");
  expect(toIsoDate(new Date(2026, 11, 9, 23, 59))).toBe("2026-12-09");
});

it("gives today in the local calendar, not UTC", () => {
  vi.useFakeTimers({ now: new Date(2026, 0, 1, 0, 30) });

  expect(todayIso()).toBe("2026-01-01");
});

it("parses YYYY-MM-DD as a local date", () => {
  const date = fromIsoDate("2026-03-14");
  expect([date.getFullYear(), date.getMonth() + 1, date.getDate()]).toEqual([
    2026, 3, 14,
  ]);
  expect(toIsoDate(date)).toBe("2026-03-14");
});
