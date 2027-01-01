import { isOverdue } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useHeld } from "../../lib/held";
import { useToday } from "../../lib/use-today";
import { heldBook } from "../books/removal";
import { heldLoan } from "../loans/loan-dialogs";
import { type Loan, openLoansQuery } from "../loans/queries";

/**
 * The loans that ask for you, lent books first and the longest overdue first.
 * `count` is the number for the badge. `rows` has those too whose entry is
 * about to be deleted, for the row that offers "Undo".
 */
export function useNeeds() {
  const lent = useQuery(openLoansQuery("lent"));
  const borrowed = useQuery(openLoansQuery("borrowed"));
  const { has } = useHeld();
  const today = useToday();
  const isListed = (loan: Loan) =>
    !has(heldBook(loan.book.id)) && !has(`contact:${loan.contact.id}`);
  const isThere = (loan: Loan) => !has(heldLoan(loan)) && isListed(loan);
  const all =
    lent.data && borrowed.data
      ? [...lent.data, ...borrowed.data].filter(isThere)
      : undefined;
  const rows = [lent, borrowed].flatMap((list) =>
    (list.data ?? [])
      .filter((loan) => isOverdue(loan, today) && isListed(loan))
      .sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? "")),
  );
  const count = rows.filter(isThere).length;
  return { rows, all, count, queries: [lent, borrowed] };
}
