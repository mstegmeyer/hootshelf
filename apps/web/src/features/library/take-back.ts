import { actionTimes } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";

/**
 * Says what was done to several books, with "Undo". `back` sends the `parts`
 * one after the other and answers how many items of each were left as they
 * are, which `stayed` puts into words. A press after a failure goes on with
 * the parts that are left.
 */
export function useOfferUndo() {
  const { t } = useTranslation("library");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  return <T>(
    message: string,
    parts: T[],
    back: (part: T) => Promise<number>,
    stayed: (count: number) => string,
  ) => {
    const left = [...parts];
    let skipped = 0;
    let busy = false;
    const offer = (options: { message: string; tone?: "error" }) =>
      toast({
        ...options,
        undo: { ms: actionTimes.undo, onClick: () => void undo() },
      });
    const undo = async () => {
      // A double press must not send it twice.
      if (busy) return;
      busy = true;
      try {
        while (left[0] !== undefined) {
          skipped += await back(left[0]);
          left.shift();
        }
        if (skipped > 0) toast({ message: stayed(skipped) });
      } catch (error) {
        busy = false;
        offer({
          message: t("selection.undoFailed", {
            reason: errorMessage(error as Error),
          }),
          tone: "error",
        });
      }
      await invalidate(queryClient, "catalogue");
    };
    offer({ message });
  };
}
