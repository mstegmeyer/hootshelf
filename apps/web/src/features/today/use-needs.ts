import { isOverdue } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useHeld } from "../../lib/held";
import { useToday } from "../../lib/use-today";
import { heldBook } from "../books/removal";
import { heldLoan } from "../loans/loan-dialogs";
import { type Loan, openLoansQuery } from "../loans/queries";

/**
 * The loans that ask for you, lent books first and the longest overdue first.
 * `count` is the number for the badge.
 */
export function useNeeds() {
  const lent = useQuery(openLoansQuery("lent"));
  const borrowed = useQuery(openLoansQuery("borrowed"));
  const { has } = useHeld();
  const today = useToday();
  const isThere = (loan: Loan) =>
    !has(heldLoan(loan)) &&
    !has(heldBook(loan.book.id)) &&
    !has(`contact:${loan.contact.id}`);
  const all =
    lent.data && borrowed.data
      ? [...lent.data, ...borrowed.data].filter(isThere)
      : undefined;
  const overdue = [lent, borrowed].flatMap((list) =>
    (list.data ?? [])
      .filter((loan) => isOverdue(loan, today) && isThere(loan))
      .sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? "")),
  );
  return { overdue, all, count: overdue.length, queries: [lent, borrowed] };
}
