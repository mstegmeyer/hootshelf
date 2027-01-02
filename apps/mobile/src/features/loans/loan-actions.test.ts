import { expect, test } from "vitest";
import {
  createOpenField,
  loanActions,
  noteChange,
  sinceChange,
} from "./loan-actions.ts";

const loan = {
  direction: "lent" as const,
  startedOn: "2026-12-03",
  endedOn: null,
  dueOn: "2027-01-15",
};

test("a loan in time is reminded of from its menu, a late one by its button", () => {
  expect(loanActions(loan, 0, "people")).toEqual([
    "remind",
    "since",
    "person",
    "returned",
    "delete",
  ]);
  expect(loanActions(loan, 2, "people")).not.toContain("remind");
  expect(loanActions(loan, 2, "person")).not.toContain("remind");
});

test("Today has no button to remind, so its menu keeps it", () => {
  expect(loanActions(loan, 2, "today")).toContain("remind");
});

test("nobody is reminded of a borrowed book", () => {
  expect(
    loanActions({ ...loan, direction: "borrowed" }, 0, "people"),
  ).not.toContain("remind");
});

test("a returned loan asks for no reminder, but its person can be corrected", () => {
  expect(loanActions({ ...loan, endedOn: "2026-12-20" }, 0, "person")).toEqual([
    "since",
    "person",
    "returned",
    "delete",
  ]);
});

test("a later first day takes an earlier due day with it", () => {
  expect(sinceChange(loan, "2026-12-01")).toEqual({
    startedOn: "2026-12-01",
  });
  expect(sinceChange(loan, "2027-01-20")).toEqual({
    startedOn: "2027-01-20",
    dueOn: "2027-01-20",
  });
  expect(sinceChange({ ...loan, dueOn: null }, "2027-01-20")).toEqual({
    startedOn: "2027-01-20",
  });
});

test("only a note that differs from the stored one is saved", () => {
  expect(noteChange("Signed", "Signed ")).toBeUndefined();
  expect(noteChange(null, "  ")).toBeUndefined();
  expect(noteChange("Signed", "")).toBeNull();
  expect(noteChange(null, " Signed ")).toBe("Signed");
});

test("one field is open at a time, and only its own card closes it", () => {
  const fields = createOpenField();
  fields.open("people:a", "since");
  fields.open("people:b", "person");
  expect(fields.view()).toEqual({ card: "people:b", field: "person" });
  fields.close("people:a");
  expect(fields.view()?.card).toBe("people:b");
  fields.close("people:b");
  expect(fields.view()).toBeNull();
});

test("closing a field leaves one that was opened in its place", () => {
  const fields = createOpenField();
  fields.open("people:a", "note");
  fields.open("people:a", "since");
  fields.close("people:a", "note");
  expect(fields.view()?.field).toBe("since");
  fields.close("people:a", "since");
  expect(fields.view()).toBeNull();
});

test("only the press that opened a field takes the keyboard to it", () => {
  const fields = createOpenField();
  fields.open("person:a", "note");
  expect(fields.takeFocus("person:b")).toBe(false);
  expect(fields.takeFocus("person:a")).toBe(true);
  expect(fields.takeFocus("person:a")).toBe(false);
});
