import { isOverdue } from "@hootshelf/core";
import type { Loan, LoanList } from "./queries";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The server's order of open loans: the longest overdue first, then the newest. */
export const byPlace = (today: string) => (a: Loan, b: Loan) => {
  const isLate = isOverdue(a, today);
  if (isLate !== isOverdue(b, today)) return isLate ? -1 : 1;
  const order = isLate
    ? compare(a.dueOn ?? "", b.dueOn ?? "")
    : compare(b.startedOn, a.startedOn);
  return order || compare(b.id, a.id);
};

/**
 * The server's `loans` of a list as the page shows them while "Undo" is on
 * offer for those in `kept`: they are returned by now, but their rows stay
 * where they are until that is over.
 */
export function withKept(
  list: LoanList,
  loans: Loan[],
  kept: Loan[],
  today: string,
): Loan[] {
  const isIn = (some: Loan[], { id }: Loan) =>
    some.some((loan) => loan.id === id);
  if (list === "returned") return loans.filter((loan) => !isIn(kept, loan));
  const missing = kept.filter(
    (loan) => loan.direction === list && !isIn(loans, loan),
  );
  return missing.length === 0
    ? loans
    : [...loans, ...missing].sort(byPlace(today));
}
