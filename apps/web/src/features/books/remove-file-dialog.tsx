import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  type BookDetail,
  type FileDetail,
  refreshCatalogue,
  removeFile,
} from "./queries";

const removeButton = "ml-3 h-11 text-[15px] md:h-9 md:text-sm";

/** Confirms removing an e-book or audiobook file from the book. */
export function RemoveFileDialog({
  book,
  file,
  trigger,
  title,
  text,
  submit,
  onRemoved,
}: {
  book: BookDetail;
  file: FileDetail;
  trigger: string;
  title: string;
  text: string;
  submit: string;
  onRemoved?: () => void | Promise<void>;
}) {
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  // From when the dialog opened: the book may load again behind it.
  const [createdAt, setCreatedAt] = useState(file.createdAt);
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const last = book.copies.length === 0 && book.files.length === 1;
  const remove = useMutation({
    mutationFn: (_: { last: boolean }) => removeFile(file.id, createdAt),
    onSuccess: async ({ removed, bookKept, bookInLibrary }, { last }) => {
      if (removed) await onRemoved?.();
      if (!bookKept) await navigate({ to: "/library", replace: true });
      toast({
        message: !removed
          ? t("books:ebook.stays")
          : !bookKept
            ? t("books:copies.removedBook", { title: book.title })
            : last && bookInLibrary
              ? t("books:remove.stays", { title: book.title })
              : t("books:ebook.removed"),
      });
      await refreshCatalogue(queryClient);
      setOpen(false);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setCreatedAt(file.createdAt);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="danger" className={removeButton}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent title={title} describedBy={textId} initialFocus={cancel}>
        <p id={textId} className="text-sm">
          {text}
        </p>
        <FormError>
          {remove.error ? errorMessage(remove.error) : undefined}
        </FormError>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ last })}
          >
            {submit}
          </Button>
          <DialogClose asChild>
            <Button ref={cancel} variant="secondary">
              {t("common:form.cancel")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
