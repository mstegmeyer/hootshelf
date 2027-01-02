import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listLoans } from "../../data/loans.ts";
import type { RefusalCode } from "../../data/queue.ts";
import { moreTimeWeeks } from "../../data/today.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useLoanRefusal } from "../loans/refusal.ts";
import { SecondaryButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { giveMoreTime } from "./more-time.ts";

const names = {
  1: "needs.oneWeek",
  2: "needs.twoWeeks",
  4: "needs.fourWeeks",
} as const;

/** Puts a loan's due day off, counted from today. */
export function MoreTimeSheet() {
  const { t } = useTranslation("today");
  const refusalMessage = useLoanRefusal("edit");
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const loan = useLocalData((db) =>
    (["lent", "borrowed"] as const)
      .flatMap((list) => listLoans(db, list).items)
      .find((item) => item.id === loanId),
  );
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  if (!loan) return null;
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
            const refused = giveMoreTime(loan, weeks);
            if (refused) setRefusal(refused);
            else router.back();
          }}
        />
      ))}
    </SheetContent>
  );
}
