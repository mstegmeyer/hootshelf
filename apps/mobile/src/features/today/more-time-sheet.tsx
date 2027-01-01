import { actionTimes, moreTimeWeeks } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listLoans } from "../../data/loans.ts";
import type { RefusalCode } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { useLoanRefusal } from "../loans/refusal.ts";
import { feel } from "../shell/feel.ts";
import { SecondaryButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { giveMoreTime, giveMoreTimeOnPage } from "./more-time.ts";

const names = {
  1: "needs.oneWeek",
  2: "needs.twoWeeks",
  4: "needs.fourWeeks",
} as const;

/** Puts a loan's due day off. */
export function MoreTimeSheet() {
  const { t } = useTranslation(["today", "loans", "common"]);
  const format = useFormat();
  const today = useToday();
  const refusalMessage = useLoanRefusal("edit");
  const { loanId, from } = useLocalSearchParams<{
    loanId: string;
    from?: "book";
  }>();
  const loan = useLocalData((db) =>
    (["lent", "borrowed"] as const)
      .flatMap((list) => listLoans(db, list).items)
      .find((item) => item.id === loanId),
  );
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  if (!loan) return null;
  const tell = (dueOn: string, undo: () => boolean) => {
    feel("done");
    const date = format.shortDay(dueOn, today);
    showSnackbar({
      message:
        loan.direction === "lent"
          ? t("loans:lend.dueBack", { date })
          : t("loans:card.goesBack", { date }),
      undoMs: actionTimes.undo,
      action: {
        label: t("common:action.undo"),
        onPress: () => {
          if (undo()) return;
          showSnackbar({ message: t("needs.changed"), tone: "error" });
        },
      },
    });
  };
  return (
    <SheetContent
      title={t("needs.moreTime")}
      subtitle={loan.book.title}
      footer={<RefusalText message={refusal && refusalMessage(refusal)} />}
    >
      {moreTimeWeeks.map((weeks) => (
        <SecondaryButton
          key={weeks}
          label={t(names[weeks])}
          onPress={() => {
            const refused =
              from === "book"
                ? giveMoreTimeOnPage(loan, weeks, tell)
                : giveMoreTime(loan, weeks);
            if (refused) setRefusal(refused);
            else router.back();
          }}
        />
      ))}
    </SheetContent>
  );
}
