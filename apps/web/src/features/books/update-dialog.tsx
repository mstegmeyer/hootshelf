import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { updateFromCatalogue } from "./queries";

/**
 * "Load details from the catalogue" in "Edit details", after a confirmation:
 * it replaces what people may have corrected by hand, at once.
 */
export function UpdateFromCatalogueDialog({
  bookId,
  open,
  onOpenChange,
  onUpdated,
}: {
  bookId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: () => void;
}) {
  const { t } = useTranslation(["books", "common"]);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const update = useMutation({
    mutationFn: () => updateFromCatalogue(bookId),
    onSuccess: async () => {
      await invalidate(queryClient, "bookMetadata");
      onOpenChange(false);
      onUpdated();
    },
  });
  const code = update.error instanceof ApiError ? update.error.code : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        update.reset();
      }}
    >
      <DialogContent
        title={t("update.title")}
        closeLabel={t("common:form.cancel")}
      >
        <p className="text-sm">{t("update.text")}</p>
        <FormError>
          {update.error &&
            (code === "metadata_not_found"
              ? t("update.notFound")
              : code === "metadata_unavailable"
                ? t("lookup.unavailable")
                : errorMessage(update.error))}
        </FormError>
        <DialogFooter>
          <Button disabled={update.isPending} onClick={() => update.mutate()}>
            {t("update.submit")}
          </Button>
          <DialogClose asChild>
            <Button variant="secondary">{t("common:form.cancel")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
