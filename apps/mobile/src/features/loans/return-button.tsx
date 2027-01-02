import { todayIso } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import type { LoanItem } from "../../data/loans.ts";
import { LocalRefusal, reopenLoan, returnLoan } from "../../data/queue.ts";
import { useErrorMessage } from "../server/call.ts";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { useAction } from "../shell/use-action.ts";
import { queueChange } from "../sync/save-change.ts";
import { useLoanRefusal } from "./refusal.ts";

/** What the phone's copy refuses, it refuses again. */
const isFinal = (error: Error) => error instanceof LocalRefusal;

/**
 * Marks a loan returned today, offline too, and takes that back while "Undo"
 * is on offer. The lists have the new state at once: `onReturned` is there to
 * keep the button in its place, until `onOver` when nothing can be taken back
 * any more. `onTakenBack` comes before that, when the loan is open again.
 */
export function useReturnLoan({
  loan,
  onReturned,
  onTakenBack,
  onOver,
}: {
  loan: LoanItem;
  onReturned: () => void;
  onTakenBack?: () => void;
  onOver: () => void;
}) {
  const { t } = useTranslation("loans");
  const refusal = useLoanRefusal("return");
  const errorMessage = useErrorMessage();
  const loanId = loan.id;
  return useAction({
    run: async () => {
      const endedOn = todayIso();
      queueChange((db, actor) => returnLoan(db, actor, { loanId, endedOn }));
      onReturned();
      return endedOn;
    },
    undo: async (endedOn) => {
      queueChange((db, actor) => reopenLoan(db, actor, { loanId, endedOn }));
      onTakenBack?.();
    },
    settled: onOver,
    gone: t("return.done"),
    isFinal,
    errorMessage: (error) =>
      error instanceof LocalRefusal ? refusal(error.code) : errorMessage(error),
  });
}

/** `useReturnLoan` as a button in a row. */
export function ReturnButton({
  loan,
  onReturned,
  onOver,
}: {
  loan: LoanItem;
  onReturned: () => void;
  onOver: () => void;
}) {
  const { t } = useTranslation("loans");
  const action = useReturnLoan({ loan, onReturned, onOver });
  return (
    <View style={styles.place}>
      <ActionButton
        action={action}
        words={{ idle: t("markReturned"), done: t("returned") }}
        about={loan.book.title}
        variant="secondary"
      />
      <ActionReason action={action} />
    </View>
  );
}

const styles = StyleSheet.create({
  place: { flexShrink: 1, alignItems: "flex-start", gap: 4 },
});
