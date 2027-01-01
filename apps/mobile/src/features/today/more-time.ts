import {
  actionTimes,
  moreTime,
  type moreTimeWeeks,
  todayIso,
} from "@hootshelf/core";
import { useSyncExternalStore } from "react";
import type { LoanItem } from "../../data/loans.ts";
import { editLoan, type RefusalCode } from "../../data/queue.ts";
import { stillGiven } from "../../data/today.ts";
import { subscribe as onDataChange } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { keptLoans } from "../people/open-loans.ts";
import { onSessionReset } from "../session/session.ts";
import { clock } from "../shell/clock.ts";
import { isScreenReaderOn } from "../shell/screen-reader.ts";
import { closingMs } from "../sync/held.ts";
import { saveChange } from "../sync/save-change.ts";

/** The loans whose card offers "Undo", with their due day before and since. */
const given = new Map<
  string,
  { before: string | null; dueOn: string | null }
>();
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

function end(loanId: string) {
  drop(loanId);
  keptLoans.today.release(loanId);
}

// Returned or put off elsewhere meanwhile, "Undo" would overwrite that.
onDataChange(() => {
  for (const [loanId, { dueOn }] of given) {
    if (!stillGiven(localDb, loanId, dueOn)) end(loanId);
  }
});

/** Leaving the page ends the offers, which with a screen reader never run out. */
export function endOffers() {
  for (const loanId of given.keys()) end(loanId);
}

/** Keeps the card of a loan on Today, with "Undo", and then folds it away. */
export function offerUndo(
  loanId: string,
  before: string | null,
  dueOn: string | null,
) {
  const entry = { before, dueOn };
  keptLoans.today.keep(loanId);
  given.set(loanId, entry);
  tell();
  // A screen reader takes longer than the offer would last.
  if (isScreenReaderOn()) return;
  clock.set(() => {
    if (given.get(loanId) !== entry) return;
    keptLoans.today.fold(loanId);
    clock.set(() => {
      if (given.get(loanId) === entry) drop(loanId);
    }, closingMs);
  }, actionTimes.undo);
}

const putOff = (loanId: string, dueOn: string | null) =>
  saveChange((db, actor) => editLoan(db, actor, { loanId, dueOn }));

/** Returns why the phone refused it, or null. */
export function giveMoreTime(
  loan: LoanItem,
  weeks: (typeof moreTimeWeeks)[number],
): RefusalCode | null {
  const dueOn = moreTime(todayIso(), loan.dueOn, weeks);
  // Kept first, or the card would be gone between the change and the offer.
  keptLoans.today.keep(loan.id);
  const refused = putOff(loan.id, dueOn);
  if (refused) {
    keptLoans.today.release(loan.id);
    return refused;
  }
  offerUndo(loan.id, loan.dueOn, dueOn);
  return null;
}

/**
 * The same on a book's page, which has no card to keep: `tell` says the new day
 * and offers `undo`, which says false once the loan was changed elsewhere.
 */
export function giveMoreTimeOnPage(
  loan: LoanItem,
  weeks: (typeof moreTimeWeeks)[number],
  tell: (dueOn: string, undo: () => boolean) => void,
): RefusalCode | null {
  const dueOn = moreTime(todayIso(), loan.dueOn, weeks);
  const refused = putOff(loan.id, dueOn);
  if (refused) return refused;
  tell(
    dueOn,
    () => stillGiven(localDb, loan.id, dueOn) && !putOff(loan.id, loan.dueOn),
  );
  return null;
}

/** Returns why the phone refused it, or null. */
export function takeBackMoreTime(loan: LoanItem): RefusalCode | null {
  const entry = given.get(loan.id);
  if (!entry) return null;
  const refused = saveChange((db, actor) =>
    editLoan(db, actor, { loanId: loan.id, dueOn: entry.before }),
  );
  if (!refused) end(loan.id);
  return refused;
}
