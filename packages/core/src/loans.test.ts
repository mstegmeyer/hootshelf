import { expect, it } from "vitest";
import { isOverdue } from "./loans.ts";

it("counts an open loan as overdue from the day after it was due", () => {
  const loan = { dueOn: "2026-10-31", endedOn: null };
  expect(isOverdue(loan, "2026-10-30")).toBe(false);
  expect(isOverdue(loan, "2026-10-31")).toBe(false);
  expect(isOverdue(loan, "2026-11-01")).toBe(true);
});

it("never counts a returned loan or one without a due day", () => {
  expect(
    isOverdue({ dueOn: "2026-10-31", endedOn: "2026-11-05" }, "2026-12-01"),
  ).toBe(false);
  expect(isOverdue({ dueOn: null, endedOn: null }, "2026-12-01")).toBe(false);
});
