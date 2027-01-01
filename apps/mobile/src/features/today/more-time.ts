import { actionTimes, todayIso } from "@hootshelf/core";
import { useSyncExternalStore } from "react";
import type { LoanItem } from "../../data/loans.ts";
import { editLoan, type RefusalCode } from "../../data/queue.ts";
import { moreTime } from "../../data/today.ts";
import { keptLoans } from "../people/open-loans.ts";
import { onSessionReset } from "../session/session.ts";
import { clock } from "../shell/clock.ts";
import { isScreenReaderOn } from "../shell/screen-reader.ts";
import { closingMs } from "../sync/held.ts";
import { saveChange } from "../sync/save-change.ts";

/** The due day each loan had before, while "Undo" is on offer on its card. */
const given = new Map<string, { before: string | null }>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

onSessionReset(() => given.clear());

export const useGivenTime = (loanId: string) =>
  useSyncExternalStore(subscribe, () => given.get(loanId));

/** For the cards to keep their order, which the new day would change. */
export const dueBefore = (loanId: string) => given.get(loanId)?.before;

function drop(loanId: string) {
  given.delete(loanId);
  tell();
}

/** Returns why the phone refused it, or null. */
export function giveMoreTime(
  loan: LoanItem,
  weeks: 1 | 2 | 4,
): RefusalCode | null {
  const dueOn = moreTime(todayIso(), weeks);
  const entry = { before: loan.dueOn };
  // Kept first, or the card would be gone between the change and this.
  keptLoans.today.keep(loan.id);
  given.set(loan.id, entry);
  const refused = saveChange((db, actor) =>
    editLoan(db, actor, { loanId: loan.id, dueOn }),
  );
  if (refused) {
    keptLoans.today.release(loan.id);
    drop(loan.id);
    return refused;
  }
  tell();
  // A screen reader takes longer than the offer would last.
  if (isScreenReaderOn()) return null;
  clock.set(() => {
    if (given.get(loan.id) !== entry) return;
    keptLoans.today.fold(loan.id);
    clock.set(() => {
      if (given.get(loan.id) === entry) drop(loan.id);
    }, closingMs);
  }, actionTimes.undo);
  return null;
}

export function takeBackMoreTime(loan: LoanItem) {
  const entry = given.get(loan.id);
  if (!entry) return;
  saveChange((db, actor) =>
    editLoan(db, actor, { loanId: loan.id, dueOn: entry.before }),
  );
  drop(loan.id);
  keptLoans.today.release(loan.id);
}
