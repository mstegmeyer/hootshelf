import { expect, it } from "vitest";
import { daysBetween } from "./queries";

it("counts whole days across the change to summer time", () => {
  expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
});

it("counts backwards for a date in the past", () => {
  expect(daysBetween("2026-03-30", "2026-03-28")).toBe(-2);
});
