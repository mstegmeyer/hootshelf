import { expect, it } from "vitest";
import { isOverdue, loanChanges } from "./loans.ts";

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

it("finds only what the person changed in the form of a loan", () => {
  const opened = {
    contact: { id: "lena", name: "Lena" },
    startedOn: "2026-11-01",
    endedOn: null,
    dueOn: "2026-12-01",
    note: null,
  };
  const form = { ...opened, contact: { id: "lena" }, note: "" };

  expect(loanChanges(opened, form)).toEqual({});
  expect(loanChanges(opened, { ...form, note: " Signed " })).toEqual({
    note: "Signed",
  });
  expect(
    loanChanges(opened, {
      contact: { id: "tom" },
      startedOn: "2026-11-02",
      endedOn: "2026-11-20",
      dueOn: null,
      note: "",
    }),
  ).toEqual({
    contact: { id: "tom" },
    startedOn: "2026-11-02",
    endedOn: "2026-11-20",
    dueOn: null,
  });
  expect(loanChanges(opened, { ...form, contact: { name: "Lena" } })).toEqual({
    contact: { name: "Lena" },
  });
  expect(loanChanges({ ...opened, note: "Signed" }, form)).toEqual({
    note: null,
  });
});
