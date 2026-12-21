import { afterEach, expect, it, vi } from "vitest";
import {
  daysBetween,
  fromIsoDate,
  isSameDay,
  latestDay,
  todayIso,
  toIsoDate,
} from "./dates.ts";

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

it("counts whole days across the change to summer time", () => {
  expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
});

it("tells a loan that starts and ends on one day", () => {
  expect(isSameDay("2026-12-21", "2026-12-21")).toBe(true);
  expect(isSameDay("2026-12-21", "2026-12-22")).toBe(false);
  expect(isSameDay("2026-12-21", "")).toBe(false);
});

it("counts backwards for a date in the past", () => {
  expect(daysBetween("2026-03-30", "2026-03-28")).toBe(-2);
});

it("allows the day after the UTC date, for the earliest time zone", () => {
  expect(latestDay(Date.UTC(2026, 5, 10, 12))).toBe("2026-06-11");
  expect(latestDay(Date.UTC(2026, 5, 10, 23, 59))).toBe("2026-06-11");
  expect(latestDay(Date.UTC(2026, 11, 31, 0, 1))).toBe("2027-01-01");
});
