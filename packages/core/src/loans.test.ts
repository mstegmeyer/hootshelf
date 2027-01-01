import { expect, it } from "vitest";
import {
  isOverdue,
  loanChanges,
  moreTime,
  moreTimeFrom,
  sinceChange,
} from "./loans.ts";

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

it("takes an earlier due day along with a later first day", () => {
  const loan = { dueOn: "2027-01-15" };
  expect(sinceChange(loan, "2026-12-01")).toEqual({ startedOn: "2026-12-01" });
  expect(sinceChange(loan, "2027-01-20")).toEqual({
    startedOn: "2027-01-20",
    dueOn: "2027-01-20",
  });
  expect(sinceChange({ dueOn: null }, "2027-01-20")).toEqual({
    startedOn: "2027-01-20",
  });
});

it("gives more time from the day a loan is due, never shortening it", () => {
  expect(moreTime("2027-01-01", "2027-01-29", 2)).toBe("2027-02-12");
});

it("gives more time from today once that is later, or without a due day", () => {
  expect(moreTime("2026-12-31", "2026-11-05", 2)).toBe("2027-01-14");
  expect(moreTime("2026-12-31", null, 1)).toBe("2027-01-07");
});

it("gives a month up to the same day of the next one, or to its last", () => {
  expect(moreTime("2027-01-01", "2026-12-24", "month")).toBe("2027-02-01");
  expect(moreTime("2026-12-31", "2027-01-31", "month")).toBe("2027-02-28");
  expect(moreTime("2027-12-15", null, "month")).toBe("2028-01-15");
});

it("counts more time from the later of today and the due day", () => {
  expect(moreTimeFrom("2027-01-01", "2027-01-29")).toBe("2027-01-29");
  expect(moreTimeFrom("2027-01-01", "2026-12-24")).toBe("2027-01-01");
  expect(moreTimeFrom("2027-01-01", null)).toBe("2027-01-01");
});
