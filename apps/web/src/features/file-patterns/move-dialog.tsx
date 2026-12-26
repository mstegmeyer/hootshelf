import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";

/** How many files a save would move, and one of them now and then. */
export type Move = {
  ebooks: number;
  audiobooks: number;
  example: { from: string; to: string } | null;
};

/** Asks before saving moves files. Open while `move` is set. */
export function MoveDialog({
  move,
  saving,
  error,
  onConfirm,
  onClose,
  returnFocus,
}: {
  move: Move | null;
  saving: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
  /** Where focus goes when the button that opened the dialog is gone. */
  returnFocus: () => HTMLElement | null;
}) {
  const { t } = useTranslation(["file-patterns", "common"]);
  const syncedId = useId();
  const title = ({ ebooks, audiobooks }: Move) => {
    const counted = {
      ebooks: t("move.ebooks", { count: ebooks }),
      audiobooks: t("move.audiobooks", { count: audiobooks }),
    };
    if (ebooks > 0 && audiobooks > 0) return t("move.titleBoth", counted);
    return t("move.title", {
      files: ebooks > 0 ? counted.ebooks : counted.audiobooks,
    });
  };
  return (
    <Dialog
      open={move !== null}
      onOpenChange={(open) => {
        // The save goes on, so the question stays until it is answered.
        if (!open && !saving) onClose();
      }}
    >
      {move && (
        <DialogContent
          title={title(move)}
          describedBy={syncedId}
          returnFocus={returnFocus}
        >
          <p id={syncedId} className="text-ink-nav text-sm leading-5">
            {t("move.synced")}
          </p>
          {move.example && (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-[10px] bg-sidebar p-3 text-[13px] leading-[19px]">
              <dt className="text-ink-muted">{t("move.now")}</dt>
              <dd className="wrap-anywhere">{move.example.from}</dd>
              <dt className="text-ink-muted">{t("move.then")}</dt>
              <dd className="font-semibold wrap-anywhere">{move.example.to}</dd>
            </dl>
          )}
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button disabled={saving} onClick={onConfirm}>
              {t("move.confirm")}
            </Button>
            <DialogClose asChild>
              <Button variant="secondary" disabled={saving}>
                {t("common:form.cancel")}
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
