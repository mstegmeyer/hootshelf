import type { LoanItem } from "../../data/loans.ts";
import type { CardBox } from "../people/open-loans.ts";

export type LoanAction = "remind" | "since" | "person" | "returned" | "delete";

/** What the "…" menu of a loan offers, on the card or row standing in `box`. */
export function loanActions(
  loan: Pick<LoanItem, "direction" | "endedOn">,
  daysLate: number,
  box: CardBox,
): LoanAction[] {
  const isOpen = loan.endedOn === null;
  // A late card has a button for it, except on Today.
  const reminds =
    isOpen && loan.direction === "lent" && (daysLate <= 0 || box === "today");
  return [
    ...(reminds ? (["remind"] as const) : []),
    "since",
    "person",
    "returned",
    "delete",
  ];
}

/** A due day cannot lie before the loan began, so it moves along. */
export function sinceChange(
  loan: Pick<LoanItem, "dueOn">,
  day: string,
): { startedOn: string; dueOn?: string } {
  return {
    startedOn: day,
    ...(loan.dueOn !== null && loan.dueOn < day && { dueOn: day }),
  };
}

/** What to save for a typed note, or undefined where it says the same. */
export function noteChange(
  stored: string | null,
  typed: string,
): string | null | undefined {
  const note = typed.trim() || null;
  return note === stored ? undefined : note;
}

export type LoanField = "since" | "person" | "returned" | "note";

/** A loan can have a card in several places: `card` is the place and the loan. */
export type OpenField = { card: string; field: LoanField } | null;

/** The one field that is unfolded in a loan card. */
export function createOpenField() {
  const listeners = new Set<() => void>();
  let now: OpenField = null;
  /** Whether the field just opened still waits for the keyboard. */
  let isNew = false;
  const show = (next: OpenField) => {
    now = next;
    for (const listener of listeners) listener();
  };
  return {
    open(card: string, field: LoanField) {
      isNew = true;
      show({ card, field });
    },
    /** With `field`, only that one: another may stand in its place by now. */
    close(card: string, field?: LoanField) {
      if (now?.card === card && (!field || now.field === field)) show(null);
    },
    takeFocus(card: string) {
      if (!isNew || now?.card !== card) return false;
      isNew = false;
      return true;
    },
    view: () => now,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
