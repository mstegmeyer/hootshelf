import { describe, expect, it } from "vitest";
import type { Loan } from "../loans/queries";
import { loansByPerson } from "./by-person";

const today = "2026-12-31";

const lena = { id: "1", name: "Lena" };
const jonas = { id: "2", name: "Jonas" };
const aylin = { id: "3", name: "Aylin" };

const loan = (
  id: string,
  contact: { id: string; name: string },
  startedOn: string,
  some: Partial<Loan> = {},
) =>
  ({
    id,
    direction: "lent",
    contact,
    startedOn,
    endedOn: null,
    dueOn: null,
    ...some,
  }) as Loan;

const ids = (loans: Loan[]) => loans.map(({ id }) => id);
const names = (people: ReturnType<typeof loansByPerson>) =>
  people.map(({ person }) => person.name);

describe("the loans of each person", () => {
  it("puts somebody with an overdue book before a newer loan", () => {
    const newer = loan("a", jonas, "2026-12-20");
    const open = loan("b", lena, "2026-12-01");
    const late = loan("c", lena, "2026-10-18", { dueOn: "2026-12-16" });
    const people = loansByPerson([newer, open, late], [], today);
    expect(people).toEqual([
      { person: lena, lent: [late, open], borrowed: [], overdue: true },
      { person: jonas, lent: [newer], borrowed: [], overdue: false },
    ]);
  });

  it("names somebody once who has a book and lent one", () => {
    const has = loan("a", aylin, "2026-11-02");
    const gave = loan("b", aylin, "2026-12-06", { direction: "borrowed" });
    expect(loansByPerson([has], [gave], today)).toEqual([
      { person: aylin, lent: [has], borrowed: [gave], overdue: false },
    ]);
  });

  it("puts the longest overdue first, in either direction, then the latest loan", () => {
    const due = (day: string) => ({ dueOn: day });
    const people = loansByPerson(
      [
        loan("a", lena, "2026-10-18", due("2026-12-16")),
        loan("b", jonas, "2026-12-20", due(today)),
      ],
      [
        loan("c", aylin, "2026-09-01", {
          direction: "borrowed",
          ...due("2026-12-01"),
        }),
        loan("d", { id: "4", name: "Tobias" }, "2026-12-24", {
          direction: "borrowed",
        }),
      ],
      today,
    );
    expect(names(people)).toEqual(["Aylin", "Lena", "Tobias", "Jonas"]);
    expect(people.map(({ overdue }) => overdue)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("keeps two people of one name apart", () => {
    const other = { id: "9", name: "Lena" };
    const people = loansByPerson(
      [loan("a", lena, "2026-12-02"), loan("b", other, "2026-12-01")],
      [],
      today,
    );
    expect(people.map(({ person, lent }) => [person.id, ids(lent)])).toEqual([
      ["1", ["a"]],
      ["9", ["b"]],
    ]);
  });
});
