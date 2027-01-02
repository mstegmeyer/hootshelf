import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Share } from "react-native";
import type { LoanItem } from "../../data/loans.ts";
import { callServer } from "../server/call.ts";
import { showActionMenu } from "../shell/action-menu";
import { type HeldKey, useHeld } from "../sync/held.ts";
import { refreshCopy, useServerReachable } from "../sync/refresh.ts";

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
 * The menu of a loan card: share a reminder for an active lent loan, mark an
 * active one returned on a day other than today and edit the loan (all work
 * offline), and delete it, which its row lets undo for a
 * while (needs the server, so it is disabled, with the reason, while that is
 * out of reach).
 */
export function useLoanMenu() {
  const { t } = useTranslation(["loans", "sync", "common"]);
  const reachable = useServerReachable();
  const { hold } = useHeld();
  const shareReminder = useShareReminder();

  const remove = (loan: LoanItem) =>
    hold({
      keys: [heldLoan(loan)],
      name: t("loanOf", { title: loan.book.title }),
      send: () =>
        callServer((api) =>
          api.loans[":id"].$delete({ param: { id: loan.id } }),
        ),
      refresh: refreshCopy,
    });

  return (loan: LoanItem) => {
    const asksBack = loan.direction === "lent" && !loan.endedOn;
    showActionMenu({
      title: loan.book.title,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        ...(asksBack
          ? [
              {
                label: t("menu.shareReminder"),
                onPress: () => shareReminder(loan),
              },
            ]
          : []),
        ...(loan.endedOn
          ? []
          : [
              {
                label: t("menu.returnedOn"),
                onPress: () =>
                  router.push({
                    pathname: "/return",
                    params: { loanId: loan.id },
                  }),
              },
            ]),
        {
          label: t("menu.edit"),
          onPress: () =>
            router.push({
              pathname: "/edit-loan",
              params: { loanId: loan.id },
            }),
        },
        {
          label: t("menu.delete"),
          destructive: true,
          disabled: !reachable,
          onPress: () => remove(loan),
        },
      ],
    });
  };
}
