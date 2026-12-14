import { expect, it } from "vitest";
import { daysBetween, isLongLoan } from "./queries";

it("counts whole days across the change to summer time", () => {
  expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
});

it("counts backwards for a date in the past", () => {
  expect(daysBetween("2026-03-30", "2026-03-28")).toBe(-2);
});

it("counts a loan as long from 60 days on", () => {
  expect(isLongLoan("2026-08-18", "2026-10-16")).toBe(false); // 59 days
  expect(isLongLoan("2026-08-18", "2026-10-17")).toBe(true); // 60 days
  expect(isLongLoan("2026-08-18", "2026-10-18")).toBe(true); // 61 days
});

it("does not count a loan from today as long", () => {
  expect(isLongLoan("2026-12-14", "2026-12-14")).toBe(false);
});
