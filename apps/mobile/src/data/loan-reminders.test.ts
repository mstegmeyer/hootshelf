import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import {
  chooseLoanReminders,
  loanRemindersChoice,
  reminderAt,
  remindersState,
  upcomingDueLoans,
} from "./loan-reminders.ts";
import { lendCopy, returnLoan } from "./queue.ts";
import { queueHousehold } from "./test/fixture.ts";

test("lists open loans due today or later, soonest first", async () => {
  const h = await queueHousehold(createTestApp());
  const dune = lendCopy(h.db, h.actor, {
    copyId: h.copies.dune,
    contact: { name: "Nina" },
    startedOn: "2026-11-10",
    dueOn: "2026-12-24",
  });
  const momo = lendCopy(h.db, h.actor, {
    copyId: h.copies.momo,
    contact: { id: h.lena },
    startedOn: "2026-11-10",
    dueOn: "2026-12-20",
  });
  expect(upcomingDueLoans(h.db, "2026-12-20")).toEqual([
    {
      id: momo,
      direction: "lent",
      dueOn: "2026-12-20",
      title: "Momo",
      contactName: "Lena",
    },
    {
      id: dune,
      direction: "lent",
      dueOn: "2026-12-24",
      title: "Dune",
      contactName: "Nina",
    },
  ]);
  expect(upcomingDueLoans(h.db, "2026-12-21").map((l) => l.id)).toEqual([dune]);
  expect(upcomingDueLoans(h.db, "2026-12-20", 1)).toHaveLength(1);

  returnLoan(h.db, h.actor, { loanId: dune, endedOn: "2026-12-01" });
  expect(upcomingDueLoans(h.db, "2026-12-21")).toEqual([]);
});

test("the choice is undecided until made, then kept", async () => {
  const h = await queueHousehold(createTestApp());
  expect(loanRemindersChoice(h.db)).toBeNull();
  chooseLoanReminders(h.db, true);
  expect(loanRemindersChoice(h.db)).toBe("on");
  chooseLoanReminders(h.db, false);
  expect(loanRemindersChoice(h.db)).toBe("off");
});

test("reminds at nine in the morning of the due day", () => {
  expect(reminderAt("2027-01-23")).toEqual(new Date(2027, 0, 23, 9));
});

test("the choice counts only as far as the system allows it", () => {
  expect(remindersState("on", "granted")).toBe("on");
  expect(remindersState("off", "granted")).toBe("off");
  expect(remindersState("on", "askable")).toBe("off");
  expect(remindersState(null, "askable")).toBeNull();
  expect(remindersState("on", "blocked")).toBe("blocked");
  expect(remindersState("off", "blocked")).toBe("blocked");
  expect(remindersState("on", null)).toBe("on");
});
