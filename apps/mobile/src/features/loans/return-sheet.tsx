import { actionTimes, toIsoDate } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listLoans } from "../../data/loans.ts";
import { type RefusalCode, reopenLoan, returnLoan } from "../../data/queue.ts";
import { useLocalData } from "../../use-local-data.ts";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { saveChange } from "../sync/save-change.ts";
import { useLoanRefusal } from "./refusal.ts";

/**
 * "Returned on another day…" of a lent or borrowed book, as the web's return
 * dialog. For today, `ReturnButton` needs one press.
 */
export function ReturnSheet() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const { t } = useTranslation("loans");
  const refusalMessage = useLoanRefusal("return");
  const loan = useLocalData((db) =>
    [...listLoans(db, "lent").items, ...listLoans(db, "borrowed").items].find(
      (item) => item.id === loanId,
    ),
  );
  const [endedOn, setEndedOn] = useState(() => toIsoDate(new Date()));
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);

  const save = () => {
    const refused = saveChange((db, actor) =>
      returnLoan(db, actor, { loanId, endedOn }),
    );
    if (refused) {
      setRefusal(refused);
      return;
    }
    router.back();
    showSnackbar({
      message: t("return.done"),
      action: { label: t("return.undo"), onPress: undo },
      undoMs: actionTimes.undo,
    });
  };

  const undo = () => {
    const refused = saveChange((db, actor) =>
      reopenLoan(db, actor, { loanId, endedOn }),
    );
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    }
  };

  return (
    <SheetContent
      title={t("return.title")}
      subtitle={
        loan
          ? `${loan.book.title} · ${
              loan.direction === "lent"
                ? t("lentToName", { name: loan.contact.name })
                : t("borrowedFromName", { name: loan.contact.name })
            }`
          : undefined
      }
      footer={
        <>
          <RefusalText message={refusal && refusalMessage(refusal)} />
          <PrimaryButton label={t("markReturned")} onPress={save} />
        </>
      }
    >
      <DateField
        label={t("return.returnedOn")}
        value={endedOn}
        onChange={setEndedOn}
        minimumDate={loan?.startedOn}
      />
    </SheetContent>
  );
}
