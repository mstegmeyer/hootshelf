import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";

export type Question = "start" | "again" | "pickUp";

/** Asked before the first play of a book that is not being read. */
export function ListenQuestion({
  question,
  error,
  pending,
  onAnswer,
  onCancel,
}: {
  question: Question | null;
  error?: string;
  pending: boolean;
  onAnswer: (answer: "start" | "looking") => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation(["audiobooks", "common"]);
  const action = {
    start: t("player.startListening"),
    again: t("player.listenAgain"),
    pickUp: t("player.pickUp"),
  };
  const text = {
    start: t("player.question.startText"),
    again: t("player.question.againText"),
    pickUp: t("player.question.startText"),
  };

  return (
    <Dialog
      open={question !== null}
      onOpenChange={(open) => !open && onCancel()}
    >
      {question && (
        <DialogContent
          title={t(`player.question.${question}`)}
          closeLabel={t("common:form.cancel")}
        >
          <p className="text-sm">{text[question]}</p>
          <FormError>{error}</FormError>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => onAnswer("looking")}
            >
              {t("player.justLooking")}
            </Button>
            <Button disabled={pending} onClick={() => onAnswer("start")}>
              {action[question]}
            </Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}
