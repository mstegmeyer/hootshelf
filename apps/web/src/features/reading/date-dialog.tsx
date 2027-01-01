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
import { refreshReading } from "./queries";

/** Changes the start date of the current read, or forgets it. */
export function DateDialog({
  bookId,
  value,
  trigger,
}: {
  bookId: string;
  value: string | null;
  trigger: ReactNode;
}) {
  const { t } = useTranslation(["reading", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [unknown, setUnknown] = useState(false);

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.reading.books[":bookId"]["start-date"].$put({
          param: { bookId },
          json: { date: unknown ? null : date },
        }),
      ),
    onSuccess: async () => {
      await refreshReading(queryClient);
      setOpen(false);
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
      <DialogContent title={t("startDate.title")} layout="sheet">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label={t("startDate.date")}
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
            {t("startDate.unknown")}
          </label>
          <FormError>
            {save.error ? errorMessage(save.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" pending={save.isPending}>
              {t("common:form.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
