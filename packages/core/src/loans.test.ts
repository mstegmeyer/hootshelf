import { expect, it } from "vitest";
import { isLongLoan, longLoanDays } from "./loans.ts";

it("counts a loan as long from 60 days on", () => {
  expect(longLoanDays).toBe(60);
  expect(isLongLoan("2026-08-18", "2026-10-16")).toBe(false); // 59 days
  expect(isLongLoan("2026-08-18", "2026-10-17")).toBe(true); // 60 days
  expect(isLongLoan("2026-08-18", "2026-10-18")).toBe(true); // 61 days
});

it("does not count a loan from today as long", () => {
  expect(isLongLoan("2026-12-14", "2026-12-14")).toBe(false);
});
