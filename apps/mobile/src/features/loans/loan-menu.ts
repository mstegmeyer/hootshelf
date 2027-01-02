import { useTranslation } from "react-i18next";
import { Share } from "react-native";
import type { LoanItem } from "../../data/loans.ts";
import { deleteLoan } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { useToday } from "../../use-today.ts";
import type { CardBox } from "../people/open-loans.ts";
import { callServer, Unreachable } from "../server/call.ts";
import { showActionMenu } from "../shell/action-menu";
import { type HeldKey, useHeld } from "../sync/held.ts";
import { refresh, refreshCopy, useServerReachable } from "../sync/refresh.ts";
import { type LoanField, loanActions } from "./loan-actions.ts";
import { openLoanField } from "./loan-details.tsx";

export const heldLoan = (loan: LoanItem): HeldKey => `loan:${loan.id}`;

/** Opens the system's sheet to send somebody a friendly reminder. */
export function useShareReminder() {
  const { t } = useTranslation("loans");
  return (loan: LoanItem) => {
    const message = t("reminder.text", {
      name: loan.contact.name,
      title: loan.book.title,
    });
    void Share.share({ message }).catch(() => {});
  };
}

/**
 * The "…" menu of a loan card or row: share a reminder, unfold a field of the
 * card and delete the loan, which its row lets undo for a while (needs the
 * server, so it is disabled, with the reason, while that is out of reach).
 */
export function useLoanMenu() {
  const { t } = useTranslation(["loans", "phone-people", "sync", "common"]);
  const reachable = useServerReachable();
  const { hold } = useHeld();
  const shareReminder = useShareReminder();
  const format = useFormat();
  const today = useToday();

  const remove = (loan: LoanItem) =>
    hold({
      keys: [heldLoan(loan)],
      name: t("loanOf", { title: loan.book.title }),
      send: async () => {
        const deleted = await deleteLoan(localDb, loan.id, {
          sync: () => refresh(),
          remove: (id) =>
            callServer((api) => api.loans[":id"].$delete({ param: { id } })),
        });
        if (!deleted) throw new Unreachable();
      },
      refresh: refreshCopy,
    });

  return (loan: LoanItem, box: CardBox, daysLate = 0) => {
    const unfold = (field: LoanField) => () =>
      openLoanField(box, loan.id, field);
    const entries = {
      remind: {
        label: t("menu.shareReminder"),
        onPress: () => shareReminder(loan),
      },
      since: {
        label: t("loans:card.since", {
          date: format.shortDay(loan.startedOn, today),
        }),
        onPress: unfold("since"),
      },
      person: {
        label: t("loans:card.someoneElse"),
        onPress: unfold("person"),
      },
      returned: {
        label:
          loan.direction === "lent"
            ? t("loans:card.cameBack")
            : t("menu.returnedOn"),
        onPress: unfold("returned"),
      },
      delete: {
        label: t("loans:card.deleteEntry"),
        destructive: true,
        disabled: !reachable,
        onPress: () => remove(loan),
      },
    };
    // A returned row shows its note only once it has one.
    const addsNote = loan.endedOn !== null && loan.note === null;
    showActionMenu({
      title: loan.book.title,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        ...(addsNote
          ? [{ label: t("lend.addNote"), onPress: unfold("note") }]
          : []),
        ...loanActions(loan, daysLate, box).map((action) => entries[action]),
      ],
    });
  };
}
