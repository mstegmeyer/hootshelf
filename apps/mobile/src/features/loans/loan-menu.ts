import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Alert, Share } from "react-native";
import type { LoanItem } from "../../data/loans.ts";
import { callServer, useErrorMessage } from "../server/call.ts";
import { showActionMenu } from "../shell/action-menu";
import { refresh, useServerReachable } from "../sync/refresh.ts";

/** Who a loan is with, as "Lent to Anna" or "Borrowed from Anna". */
export function useLoanWho() {
  const { t } = useTranslation("loans");
  return (loan: LoanItem) =>
    loan.direction === "lent"
      ? t("lentToName", { name: loan.contact.name })
      : t("borrowedFromName", { name: loan.contact.name });
}

/**
 * The menu of a loan card: share a reminder for an active lent loan (works
 * offline), and edit or delete the loan (both need the server, so they are
 * disabled, with the reason, while it is out of reach).
 */
export function useLoanMenu() {
  const { t } = useTranslation(["loans", "sync", "common"]);
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const who = useLoanWho();

  const shareReminder = (loan: LoanItem) => {
    const message = t("reminder.text", {
      name: loan.contact.name,
      title: loan.book.title,
    });
    void Share.share({ message }).catch(() => {});
  };

  const remove = async (loan: LoanItem) => {
    try {
      await callServer((api) =>
        api.loans[":id"].$delete({ param: { id: loan.id } }),
      );
    } catch (error) {
      Alert.alert(t("delete.title"), errorMessage(error as Error));
      return;
    }
    await refresh();
  };

  const confirmDelete = (loan: LoanItem) =>
    Alert.alert(
      t("delete.title"),
      `${loan.book.title} · ${who(loan)}\n\n${t("delete.text")}`,
      [
        { text: t("common:form.cancel"), style: "cancel" },
        {
          text: t("delete.submit"),
          style: "destructive",
          onPress: () => remove(loan),
        },
      ],
    );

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
        {
          label: t("menu.edit"),
          disabled: !reachable,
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
          onPress: () => confirmDelete(loan),
        },
      ],
    });
  };
}
