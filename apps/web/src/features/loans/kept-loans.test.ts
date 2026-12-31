import { describe, expect, it } from "vitest";
import { withKept } from "./kept-loans";
import type { Loan } from "./queries";

const today = "2026-12-31";

const loan = (id: string, startedOn: string, some: Partial<Loan> = {}) =>
  ({
    id,
    direction: "lent",
    startedOn,
    endedOn: null,
    dueOn: null,
    ...some,
  }) as Loan;

const longLate = loan("a", "2026-12-01", { dueOn: "2026-12-10" });
const late = loan("b", "2026-12-05", { dueOn: "2026-12-30" });
const dueToday = loan("c", "2026-12-20", { dueOn: today });
const twin = loan("e", "2026-10-02");
const otherTwin = loan("d", "2026-10-02");
const oldest = loan("f", "2026-09-01");
/** As the server lists them. */
const all = [longLate, late, dueToday, twin, otherTwin, oldest];

describe("a list while Undo is on offer", () => {
  it.each(all.map((kept) => [kept.id, kept] as const))(
    "keeps the row of %s in its place",
    (_id, kept) => {
      const rest = all.filter((other) => other !== kept);
      expect(withKept("lent", rest, [kept], today)).toEqual(all);
    },
  );

  it("keeps two that are gone", () => {
    const rest = [longLate, dueToday, oldest];
    expect(withKept("lent", rest, [otherTwin, late, twin], today)).toEqual(all);
  });

  it("shows one once that the server still has, or has again", () => {
    expect(withKept("lent", all, [late], today)).toEqual(all);
  });

  it("shows it only where it stood, and not under Returned yet", () => {
    const back = { ...late, endedOn: today };
    const history = loan("h", "2026-08-01", { endedOn: "2026-08-09" });
    expect(withKept("borrowed", [], [late], today)).toEqual([]);
    expect(withKept("returned", [back, history], [late], today)).toEqual([
      history,
    ]);
  });
});
