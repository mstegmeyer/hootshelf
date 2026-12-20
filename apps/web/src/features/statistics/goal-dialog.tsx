import { maxGoalBooks, maxGoalPages } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";

export type GoalTargets = {
  books: number | null;
  pages: number | null;
};

function parsePositiveInt(raw: string): number | null | "invalid" {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return "invalid";
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1) return "invalid";
  return value;
}

export function GoalDialog({
  year,
  current,
  onClose,
}: {
  year: number;
  current: GoalTargets | null;
  onClose: () => void;
}) {
  const { t } = useTranslation(["statistics", "common"]);
  const format = useFormat();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const booksInput = useRef<HTMLInputElement>(null);

  const [booksRaw, setBooksRaw] = useState(
    current?.books ? String(current.books) : "",
  );
  const [pagesRaw, setPagesRaw] = useState(
    current?.pages ? String(current.pages) : "",
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (targets: GoalTargets) =>
      unwrap(
        api.statistics.goals[":year"].$put({
          param: { year: String(year) },
          json: targets,
        }),
      ),
    onSuccess: async () => {
      await invalidate(queryClient, "statistics");
      toast({ message: t("goal.saved") });
      onClose();
    },
  });

  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.statistics.goals[":year"].$delete({
          param: { year: String(year) },
        }),
      ),
    onSuccess: async () => {
      await invalidate(queryClient, "statistics");
      toast({ message: t("goal.removed") });
      onClose();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const books = parsePositiveInt(booksRaw);
    const pages = parsePositiveInt(pagesRaw);
    if (books === "invalid" || pages === "invalid") {
      setValidationError(t("goal.invalidNumber"));
      return;
    }
    if (books === null && pages === null) {
      setValidationError(t("goal.needTarget"));
      return;
    }
    if (books !== null && books > maxGoalBooks) {
      setValidationError(
        t("goal.tooManyBooks", { max: format.number(maxGoalBooks) }),
      );
      return;
    }
    if (pages !== null && pages > maxGoalPages) {
      setValidationError(
        t("goal.tooManyPages", { max: format.number(maxGoalPages) }),
      );
      return;
    }
    setValidationError(null);
    save.mutate({ books, pages });
  };

  const pending = save.isPending || remove.isPending;
  const serverError = save.error ?? remove.error;

  return (
    <Dialog open onOpenChange={(open) => open || onClose()}>
      <DialogContent
        title={t("goal.dialogTitle", { year })}
        closeLabel={t("common:form.cancel")}
        layout="sheet"
        initialFocus={booksInput}
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-ink-muted text-sm leading-5">
            {t("goal.dialogHint")}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              ref={booksInput}
              label={t("goal.booksLabel")}
              inputMode="numeric"
              placeholder={t("goal.booksPlaceholder")}
              value={booksRaw}
              onChange={(event) => {
                setBooksRaw(event.target.value);
                setValidationError(null);
              }}
            />
            <Field
              label={t("goal.pagesLabel")}
              inputMode="numeric"
              placeholder={t("goal.pagesPlaceholder")}
              value={pagesRaw}
              onChange={(event) => {
                setPagesRaw(event.target.value);
                setValidationError(null);
              }}
            />
          </div>
          {validationError && <FormError>{validationError}</FormError>}
          {serverError && <FormError>{errorMessage(serverError)}</FormError>}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {t("common:form.save")}
            </Button>
            {current && (
              <Button
                type="button"
                variant="danger"
                disabled={pending}
                onClick={() => remove.mutate()}
              >
                {t("goal.remove")}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={onClose}
            >
              {t("common:form.cancel")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
