import { formatPath, isOverdue } from "@hootshelf/core";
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

/**
 * The places of the people with these `ids`: who had one keeps it, and each new
 * one comes after the person before them.
 */
export function keepPlaces(places: readonly string[], ids: readonly string[]) {
  const all = [...places];
  for (const [index, id] of ids.entries()) {
    if (all.includes(id)) continue;
    const before = ids[index - 1];
    all.splice(before === undefined ? 0 : all.indexOf(before) + 1, 0, id);
  }
  return all;
}

type CopyFormat = NonNullable<NonNullable<Loan["copy"]>["format"]>;

/**
 * What tells the copy of a loan from the others `among` which its title occurs
 * again: its place, or its format, or both.
 */
export function whichCopy(
  loan: Loan,
  among: readonly Loan[],
  nameOf: (format: CopyFormat) => string,
) {
  const wordsOf = ({ copy }: Loan) => {
    const place = formatPath(copy?.locationPath ?? []);
    const format = copy?.format ? nameOf(copy.format) : "";
    return [place, format, [place, format].filter(Boolean).join(", ")];
  };
  const others = among
    .filter(({ id, book }) => id !== loan.id && book.title === loan.book.title)
    .map(wordsOf);
  if (others.length === 0) return undefined;
  return wordsOf(loan).find(
    (words, index) => words && others.every((other) => other[index] !== words),
  );
}
