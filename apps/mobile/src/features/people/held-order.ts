import type { CardBox } from "./open-loans.ts";

/** A card whose due day is being chosen, and the list as it was before that. */
export type HeldCard = {
  box: CardBox;
  loanId: string;
  daysLate: number;
  order: readonly string[];
};

type Card = { loan: { id: string }; daysLate: number };

/** A new due day must not move the cards under the finger that chooses it. */
export function asHeld<T extends Card>(cards: T[], held: HeldCard | null): T[] {
  if (!held) return cards;
  const place = ({ loan }: T) => {
    const index = held.order.indexOf(loan.id);
    return index < 0 ? held.order.length : index;
  };
  return [...cards]
    .sort((a, b) => place(a) - place(b))
    .map((card) =>
      card.loan.id === held.loanId
        ? { ...card, daysLate: held.daysLate }
        : card,
    );
}

export function putFirst<T extends Card>(
  cards: T[],
  loanId: string | undefined,
): T[] {
  return [...cards].sort(
    (a, b) => Number(b.loan.id === loanId) - Number(a.loan.id === loanId),
  );
}

export type Choice = HeldCard & {
  /** Its due day before, and the one chosen since. */
  before: string | null;
  chosen?: string | null;
};

const listeners = new Set<() => void>();
let choice: Choice | null = null;

/** The one card whose due day is being chosen. */
export const heldCard = {
  view: () => choice,
  show(next: Choice | null) {
    choice = next;
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
