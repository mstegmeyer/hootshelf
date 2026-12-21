import { todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { type CurrentReading, refreshReading } from "./queries";
import { useConfirmFinished } from "./use-finish";

/**
 * Changes the start or finish date of the current read, or forgets it. Given
 * `confirm`, a finish is a new one: it is confirmed with a toast that offers
 * to undo it.
 */
export function DateDialog({
  bookId,
  kind,
  value,
  trigger,
  confirm,
}: {
  bookId: string;
  kind: "start" | "finish";
  value: string | null;
  trigger: ReactNode;
  confirm?: {
    book: { id: string; title: string };
    /** The current read-through before the finish, null for none. */
    before: Pick<CurrentReading, "status"> | null;
  };
}) {
  const { t } = useTranslation(["reading", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [unknown, setUnknown] = useState(false);

  const save = useMutation({
    mutationFn: () => {
      const request = {
        param: { bookId },
        json: { date: unknown ? null : date },
      };
      return unwrap(
        kind === "start"
          ? api.reading.books[":bookId"]["start-date"].$put(request)
          : api.reading.books[":bookId"].finish.$post(request),
      );
    },
    onSuccess: async (state) => {
      await refreshReading(queryClient);
      setOpen(false);
      if (confirm && kind === "finish") {
        confirmFinished({ ...confirm, finished: state.current });
      }
    },
  });

  const openChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setDate(value ?? todayIso());
    setUnknown(value === null);
    save.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title={t(`${kind}Date.title`)}
        closeLabel={t("common:form.cancel")}
        layout="sheet"
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label={t(`${kind}Date.date`)}
            type="date"
            required={!unknown}
            max={todayIso()}
            disabled={unknown}
            autoFocus={!unknown}
            value={unknown ? "" : date}
            onChange={(event) => setDate(event.target.value)}
          />
          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={unknown}
              onChange={(event) => setUnknown(event.target.checked)}
              // With the date unknown its field is disabled: start here.
              autoFocus={unknown}
              className="size-4 accent-accent"
            />
            {t(`${kind}Date.unknown`)}
          </label>
          <FormError>
            {save.error ? errorMessage(save.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {t("common:form.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
