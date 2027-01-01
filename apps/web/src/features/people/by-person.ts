import { isOverdue } from "@hootshelf/core";
import { byPlace } from "../loans/kept-loans";
import type { Loan } from "../loans/queries";

export type PersonLoans = {
  person: { id: string; name: string };
  /** The books they have of ours. */
  lent: Loan[];
  /** The books we have of theirs. */
  borrowed: Loan[];
  overdue: boolean;
};

/**
 * The open loans of each person: who is longest overdue first, then who has the
 * latest loan. Grouped by `id`, since older data can have two of one name.
 */
export function loansByPerson(
  lent: readonly Loan[],
  borrowed: readonly Loan[],
  today: string,
): PersonLoans[] {
  const inOrder = [...lent, ...borrowed].sort(byPlace(today));
  const people = new Map<string, PersonLoans>();
  for (const loan of inOrder) {
    const { id, name } = loan.contact;
    const of = people.get(id) ?? {
      person: { id, name },
      lent: [],
      borrowed: [],
      overdue: false,
    };
    of[loan.direction].push(loan);
    of.overdue ||= isOverdue(loan, today);
    people.set(id, of);
  }
  return [...people.values()];
}
