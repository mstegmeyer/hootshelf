import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { usePlayer } from "../audiobooks/player";
import {
  lentTitle,
  type Removable,
  removalOf,
  removalOutcome,
  removalRequest,
} from "./removal";

/**
 * Asks before removing one or several books from the library with all their
 * copies and files, then removes them in one request and says so in a toast.
 */
export function RemoveBooksDialog({
  open,
  onOpenChange,
  books,
  onRemoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  books: Removable[];
  /** Runs once the books are gone, before the queries are refreshed. */
  onRemoved: () => void | Promise<void>;
}) {
  const { t } = useTranslation(["books", "common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const toast = useToast();
  const player = usePlayer();
  const removal = removalOf(books);
  const remove = useMutation({
    mutationFn: () =>
      unwrap(api.books.remove.$post({ json: removalRequest(books) })),
    onSuccess: async (answer) => {
      // Before the queries refresh: the player must not ask for the deleted file.
      const playing = player.playing;
      if (playing && books.some((book) => book.id === playing.bookId)) {
        await player.close({ save: false });
      }
      await onRemoved();
      onOpenChange(false);
      const { removed, staying } = removalOutcome(books, answer);
      const message = [];
      if (removed > 0) message.push(t("remove.done", { count: removed }));
      if (staying.length === 1) {
        message.push(t("remove.stays", { title: staying[0] }));
      } else if (staying.length > 1) {
        message.push(t("remove.staysMany", { count: staying.length }));
      }
      toast({ message: message.join(" ") });
      await invalidate(queryClient, "booksRemoved");
    },
  });

  const what = [
    removal.copies > 0 && t("remove.copies", { count: removal.copies }),
    removal.ebooks > 0 && t("remove.ebooks", { count: removal.ebooks }),
    removal.audiobooks > 0 &&
      t("remove.audiobooks", { count: removal.audiobooks }),
  ].filter((part): part is string => Boolean(part));

  const error = remove.error;
  const lent =
    error instanceof ApiError && error.code === "copy_lent"
      ? lentTitle(books, error.details.bookId)
      : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        remove.reset();
      }}
    >
      <DialogContent
        title={t("remove.title", { count: removal.books })}
        describedBy={textId}
        initialFocus={cancel}
      >
        <div id={textId} className="flex flex-col gap-2 text-sm">
          <p>
            {t("remove.summary", { count: removal.books })}
            {what.length > 0 &&
              ` ${t("remove.with", { what: format.list(what) })}`}
          </p>
          <p className="text-ink-muted">{t("remove.history")}</p>
        </div>
        <FormError>
          {error &&
            (error instanceof ApiError && error.code === "copy_lent"
              ? lent
                ? t("remove.lent", { title: lent })
                : t("remove.lentUnknown")
              : errorMessage(error))}
        </FormError>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {t("remove.submit")}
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
