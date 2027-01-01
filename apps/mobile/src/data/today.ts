// What asks for the person on Today, which is also the number on its tab.
// The goal is no such thing: it has a card of its own, as on the web.

import { eq } from "drizzle-orm";
import { activityCount, type IsActivityHeld } from "./activity.ts";
import type { LoanItem } from "./loans.ts";
import { openLoans } from "./people.ts";
import { type LocalDb, loan as loans } from "./schema.ts";

export type Need =
  | { kind: "loan"; loan: LoanItem; daysLate: number }
  | { kind: "activity"; count: number };

type IsHeld = (
  key: `loan:${string}` | Parameters<IsActivityHeld>[0],
) => boolean;

/** Overdue loans, lent or borrowed, and then the activity as one thing. */
export function todayNeeds(
  db: LocalDb,
  today: string,
  isHeld: IsHeld = () => false,
): Need[] {
  const loans: Need[] = openLoans(db, today)
    .filter(({ loan, daysLate }) => daysLate > 0 && !isHeld(`loan:${loan.id}`))
    .map((open) => ({ kind: "loan", ...open }));
  const count = activityCount(db, isHeld);
  return count > 0 ? [...loans, { kind: "activity", count }] : loans;
}

/** The new due day: so many weeks from today, not from the old day. */
export const moreTimeWeeks = [1, 2, 4] as const;

export const moreTime = (
  today: string,
  weeks: (typeof moreTimeWeeks)[number],
) =>
  new Date(Date.parse(today) + weeks * 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Whether the loan is still as "More time" left it: open, and due then. */
export function stillGiven(db: LocalDb, loanId: string, dueOn: string | null) {
  const found = db
    .select({ dueOn: loans.dueOn, endedOn: loans.endedOn })
    .from(loans)
    .where(eq(loans.id, loanId))
    .get();
  return found?.endedOn === null && found.dueOn === dueOn;
}
