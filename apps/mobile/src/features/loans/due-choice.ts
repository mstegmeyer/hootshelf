import { isOverdue, todayIso } from "@hootshelf/core";
import { useSyncExternalStore } from "react";
import type { LoanItem } from "../../data/loans.ts";
import { openLoans } from "../../data/people.ts";
import { localDb } from "../../local-db.ts";
import { heldCard } from "../people/held-order.ts";
import { type CardBox, keptLoans } from "../people/open-loans.ts";
import { offerUndo } from "../today/more-time.ts";

export const useHeldCard = (box: CardBox) => {
  const now = useSyncExternalStore(heldCard.subscribe, heldCard.view);
  return now?.box === box ? now : null;
};

export function holdCard(box: CardBox, loan: LoanItem) {
  const choice = heldCard.view();
  if (choice?.box === box && choice.loanId === loan.id) return;
  if (choice) endChoice(choice.loanId);
  const cards = openLoans(localDb, todayIso(), {
    contactId: box === "person" ? loan.contact.id : undefined,
    kept: keptLoans[box].view().ids,
  });
  heldCard.show({
    box,
    loanId: loan.id,
    before: loan.dueOn,
    daysLate: cards.find((card) => card.loan.id === loan.id)?.daysLate ?? 0,
    order: cards.map((card) => card.loan.id),
  });
}

export function choseDay(loanId: string, day: string | null) {
  const choice = heldCard.view();
  if (choice?.loanId === loanId) heldCard.show({ ...choice, chosen: day });
}

/**
 * The calendar closed. A card of Today that is not late any more goes as after
 * "More time", with the same "Undo"; `offers` is false where the page is left.
 */
export function endChoice(loanId: string, offers = true) {
  const ended = heldCard.view();
  if (ended?.loanId !== loanId) return;
  const { box, before, chosen } = ended;
  if (
    offers &&
    box === "today" &&
    chosen !== undefined &&
    !isOverdue({ dueOn: chosen, endedOn: null }, todayIso())
  ) {
    offerUndo(loanId, before, chosen);
  }
  heldCard.show(null);
}
