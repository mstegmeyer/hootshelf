// Which loans the phone reminds of on their due day, and whether it does.
// The notifications themselves are scheduled by
// src/features/loans/reminders.ts.

import { fromIsoDate } from "@hootshelf/core";
import { and, asc, eq, gte, isNull } from "drizzle-orm";
import { book, contact, type LocalDb, loan, setting } from "./schema.ts";
import { dataChanged } from "./version.ts";

const KEY = "loanReminders";

// A notification at this hour of the due day, in the phone's time zone.
const hour = 9;

/** When a loan due on `dueOn` is reminded of. */
export function reminderAt(dueOn: string): Date {
  const at = fromIsoDate(dueOn);
  at.setHours(hour, 0, 0, 0);
  return at;
}

/** Whether the system lets the app notify, and if not, whether it may ask. */
export type NotificationAccess = "granted" | "askable" | "blocked";

/**
 * Whether reminders come: the choice as far as the system allows it, which
 * is not known (null) right after the app has started.
 */
export function remindersState(
  choice: "on" | "off" | null,
  access: NotificationAccess | null,
): "on" | "off" | "blocked" | null {
  if (access === "blocked") return "blocked";
  if (access === "askable" && choice === "on") return "off";
  return choice;
}

/**
 * Whether this phone reminds of due loans: "on", "off", or null while nobody
 * has decided, which the first due day saved here asks about.
 */
export function loanRemindersChoice(db: LocalDb): "on" | "off" | null {
  const row = db.select().from(setting).where(eq(setting.key, KEY)).get();
  return row?.value === "on" || row?.value === "off" ? row.value : null;
}

/** Turns the reminders on or off on this phone and tells subscribers. */
export function chooseLoanReminders(db: LocalDb, on: boolean) {
  const value = on ? "on" : "off";
  db.insert(setting)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
  dataChanged();
}

export type DueLoan = {
  id: string;
  direction: "lent" | "borrowed";
  dueOn: string;
  title: string;
  contactName: string;
};

/**
 * The household's open loans due on `today` or later, soonest first. At most
 * `limit`: iOS keeps no more than 64 notifications waiting for an app.
 */
export function upcomingDueLoans(
  db: LocalDb,
  today: string,
  limit = 50,
): DueLoan[] {
  return db
    .select({
      id: loan.id,
      direction: loan.direction,
      dueOn: loan.dueOn,
      title: book.title,
      contactName: contact.name,
    })
    .from(loan)
    .innerJoin(book, eq(book.id, loan.bookId))
    .innerJoin(contact, eq(contact.id, loan.contactId))
    .where(and(isNull(loan.endedOn), gte(loan.dueOn, today)))
    .orderBy(asc(loan.dueOn), asc(loan.id))
    .limit(limit)
    .all()
    .flatMap((row) =>
      row.dueOn === null ? [] : [{ ...row, dueOn: row.dueOn }],
    );
}
