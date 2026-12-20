import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";

export type ReadQuestionKind = "start" | "again" | "pickUp";

/** Asked before opening an e-book whose status is not currently "reading". */
export function ReadQuestion({
  question,
  error,
  pending,
  onAnswer,
  onCancel,
}: {
  question: ReadQuestionKind | null;
  error?: string;
  pending: boolean;
  onAnswer: (answer: "start" | "looking") => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation(["reader", "reading", "common"]);
  const action = {
    start: t("startReading"),
    again: t("readAgain"),
    pickUp: t("reading:abandoned.pickUp"),
  };
  const text = {
    start: t("question.startText"),
    again: t("question.againText"),
    pickUp: t("question.startText"),
  };

  return (
    <Dialog
      open={question !== null}
      onOpenChange={(open) => !open && onCancel()}
    >
      {question && (
        <DialogContent
          title={t(`question.${question}`)}
          closeLabel={t("common:form.cancel")}
        >
          <p className="text-sm">{text[question]}</p>
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button disabled={pending} onClick={() => onAnswer("start")}>
              {action[question]}
            </Button>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => onAnswer("looking")}
            >
              {t("justLooking")}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
