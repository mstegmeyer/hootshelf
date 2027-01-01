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
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { usePlayer } from "../audiobooks/player";
import { useRemovalTexts } from "./hold-removal";
import {
  type Removable,
  removalOf,
  removalOutcome,
  removeInParts,
} from "./removal";

/**
 * Asks before removing one or several books from the library with all their
 * copies and files, then removes them in one request and says so in a toast.
 * Without files, `useHoldBooks` removes them instead, and nothing is asked.
 */
export function RemoveBooksDialog({
  open,
  onOpenChange,
  books,
  note,
  onRemoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  books: Removable[];
  /** Follows what the message says once they are gone. */
  note?: string;
  /** Runs once the books are gone, before the queries are refreshed. */
  onRemoved: () => void | Promise<void>;
}) {
  const { t } = useTranslation(["books", "common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const format = useFormat();
  const texts = useRemovalTexts();
  const queryClient = useQueryClient();
  const toast = useToast();
  const player = usePlayer();
  const removal = removalOf(books);
  const remove = useMutation({
    mutationFn: () =>
      removeInParts(books, (json) => unwrap(api.books.remove.$post({ json }))),
    onSuccess: async (answer) => {
      // Before the queries refresh: the player must not ask for the deleted file.
      const playing = player.playing;
      if (playing && answer.sent.some((book) => book.id === playing.bookId)) {
        await player.close({ save: false });
      }
      await onRemoved();
      onOpenChange(false);
      const { removed, staying } = removalOutcome(answer.sent, answer);
      const message = [
        removed > 0 && t("remove.done", { count: removed }),
        texts.staying(staying),
        answer.error && texts.refused(answer.error, books),
        note,
      ].filter(Boolean);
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
          {remove.error ? texts.refused(remove.error, books) : undefined}
        </FormError>
        <DialogFooter>
          <Button
            variant="danger"
            pending={remove.isPending}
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
