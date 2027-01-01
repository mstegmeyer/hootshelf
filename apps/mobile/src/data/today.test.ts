import { beforeAll, describe, expect, test } from "vitest";
import { editLoan, lendCopy, reopenLoan, returnLoan } from "./queue.ts";
import { copy, loan } from "./schema.ts";
import { localCopy } from "./test/fixture.ts";
import { type Household, setup } from "./test/queue-setup.ts";
import { keepToAdd } from "./to-add.ts";
import { moreTime, stillGiven, todayNeeds } from "./today.ts";

let h: Household;
let late = "";
beforeAll(async () => {
  h = await setup();
  for (const { id, endedOn } of h.db.select().from(loan).all()) {
    if (!endedOn) {
      returnLoan(h.db, h.actor, { loanId: id, endedOn: "2026-12-31" });
    }
  }
  const lend = (bookId: string, name: string, dueOn: string) => {
    const copyId = h.db
      .select()
      .from(copy)
      .all()
      .find((each) => each.bookId === bookId)?.id;
    lendCopy(h.db, h.actor, {
      copyId: copyId ?? "",
      contact: { name },
      startedOn: "2026-10-02",
      dueOn,
    });
  };
  lend(h.books.hobbit, "Lena", "2026-11-01");
  lend(h.books.momo, "Tom", "2026-12-16");
  late =
    h.db
      .select()
      .from(loan)
      .all()
      .find((each) => each.dueOn === "2026-11-01")?.id ?? "";
});

const kinds = (today: string) =>
  todayNeeds(h.db, today).map(({ kind }) => kind);

describe("what needs you", () => {
  test("is every overdue loan, and not one given back", () => {
    expect(kinds("2026-11-10")).toEqual(["loan"]);
    expect(kinds("2026-12-31")).toEqual(["loan", "loan"]);
    returnLoan(h.db, h.actor, { loanId: late, endedOn: "2026-12-31" });
    expect(kinds("2026-12-31")).toHaveLength(1);
    reopenLoan(h.db, h.actor, { loanId: late });
    expect(kinds("2026-12-31")).toHaveLength(2);
  });

  test("is not a loan whose deletion is still held", () => {
    const held = (key: string) => key === `loan:${late}`;
    expect(todayNeeds(h.db, "2026-12-31", held)).toHaveLength(1);
  });

  test("counts the activity as one thing", () => {
    for (const isbn13 of ["9780441013593", "9780547928227"]) {
      keepToAdd(h.db, {
        isbn13,
        destination: { kind: "reading-list" },
        scannedAt: 1,
      });
    }
    expect(todayNeeds(h.db, "2026-11-10").at(-1)).toEqual({
      kind: "activity",
      count: 2,
    });
    expect(todayNeeds(h.db, "2026-11-10")).toHaveLength(2);
  });

  test("is nothing on an empty phone", () => {
    expect(todayNeeds(localCopy(), "2026-12-31")).toEqual([]);
  });
});

test("more time counts from today", () => {
  expect(moreTime("2026-12-31", 2)).toBe("2027-01-14");
});

test("more time is on offer only while the loan is as it left it", () => {
  const given = () => stillGiven(h.db, late, "2026-12-24");
  editLoan(h.db, h.actor, { loanId: late, dueOn: "2026-12-24" });
  expect(given()).toBe(true);
  editLoan(h.db, h.actor, { loanId: late, dueOn: "2026-12-30" });
  expect(given()).toBe(false);
  editLoan(h.db, h.actor, { loanId: late, dueOn: "2026-12-24" });
  returnLoan(h.db, h.actor, { loanId: late, endedOn: "2026-12-31" });
  expect(given()).toBe(false);
});
