import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { controlBeside } from "../../components/ui/held-row";
import type { Loan } from "./queries";
import { useReturn } from "./return-button";

/** How late a click on "Undo" can come and still be meant for it. */
const lateClickMs = 500;

/** The loans just marked returned, which keep their row while "Undo" is on offer. */
export function useKept() {
  const [loans, setLoans] = useState<Loan[]>([]);
  const [moved, setMoved] = useState<string[][]>([]);
  return {
    loans,
    has: ({ id }: Loan) => loans.some((loan) => loan.id === id),
    keep: (loan: Loan) =>
      setLoans((loans) =>
        loans.some(({ id }) => id === loan.id) ? loans : [...loans, loan],
      ),
    letGo: ({ id }: Loan) =>
      setLoans((loans) => loans.filter((loan) => loan.id !== id)),
    /** With the `id`s of the loans whose rows were below the one that went. */
    rowHasGone: (below: string[]) => {
      setMoved((all) => [...all, below]);
      setTimeout(
        () => setMoved((all) => all.filter((ids) => ids !== below)),
        lateClickMs,
      );
    },
    /** Whether this loan's row has just moved up, maybe under the pointer. */
    hasMoved: ({ id }: Loan) => moved.some((ids) => ids.includes(id)),
  };
}
export type Kept = ReturnType<typeof useKept>;

/** The `id`s of the loans below a row, as far as they are on the screen. */
const loansBelow = (row: Element) =>
  [...document.querySelectorAll<HTMLElement>("[data-loan]")]
    .filter(
      (place) =>
        row.compareDocumentPosition(place) & Node.DOCUMENT_POSITION_FOLLOWING &&
        !row.contains(place) &&
        place.checkVisibility(),
    )
    .map((place) => place.dataset.loan ?? "");

/**
 * The return of the loan in a row, which goes when that cannot be undone any
 * more. `place` is for the element in the row that holds the button.
 */
export function useReturnFromRow(loan: Loan, kept: Kept) {
  const place = useRef<HTMLDivElement>(null);
  const action = useReturn({
    loanId: async () => loan.id,
    book: loan.book.title,
    direction: loan.direction,
    onReturned: () => kept.keep(loan),
    onOver: () => {
      const row = place.current?.closest("li, tr");
      if (!row) {
        kept.letGo(loan);
        return;
      }
      const hadFocus = row.contains(document.activeElement);
      const beside = hadFocus ? controlBeside(row) : undefined;
      const below = loansBelow(row);
      flushSync(() => kept.letGo(loan));
      // After an undo the row stays.
      if (row.isConnected) return;
      kept.rowHasGone(below);
      beside?.focus({ preventScroll: true });
    },
  });
  return { action, place: { ref: place, "data-loan": loan.id } };
}
