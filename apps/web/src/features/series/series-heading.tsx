import { useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Field, FormError } from "../../components/ui/field";
import { ApiError, api, unwrap } from "../../lib/api";
import { useHeld } from "../../lib/held";
import { invalidateHeld, queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { heldSeries, type Series, useRenameSeries } from "./queries";

/** The name of the series the library is filtered by, with rename and delete. */
export function SeriesHeading({
  series,
  onDeleted,
}: {
  series: Series;
  onDeleted: () => void;
}) {
  const { t } = useTranslation("series");
  const queryClient = useQueryClient();
  const { has, hold } = useHeld();
  const errorMessage = useErrorMessage();
  const [renaming, setRenaming] = useState(false);

  const remove = () => {
    hold({
      keys: [heldSeries(series)],
      name: series.name,
      send: (init) =>
        unwrap(
          api.series[":id"].$delete({ param: { id: series.id } }, { init }),
        ),
      refresh: () =>
        invalidateHeld(queryClient, "series", queryKeys.series.all),
      message: t("deleted", { name: series.name }),
      errorMessage: (error) =>
        error instanceof ApiError && error.code === "series_not_empty"
          ? t("notEmpty")
          : errorMessage(error),
    });
    onDeleted();
  };

  if (has(heldSeries(series))) return null;

  return (
    <div className="mb-4 flex items-center gap-1 md:mb-6">
      <h2 className="min-w-0 break-words font-semibold font-serif text-[22px] leading-7">
        {series.name}
      </h2>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("menu", { name: series.name })}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted md:size-9"
        >
          <MoreHorizontal aria-hidden size={18} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => setRenaming(true)}>
            {t("rename")}
          </DropdownMenuItem>
          {series.bookCount === 0 && (
            <DropdownMenuItem onSelect={remove}>{t("delete")}</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameDialog
        series={series}
        open={renaming}
        onClose={() => setRenaming(false)}
      />
    </div>
  );
}

function RenameDialog({
  series,
  open,
  onClose,
}: {
  series: Series;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(["series", "common"]);
  const errorMessage = useErrorMessage();
  const rename = useRenameSeries(series.id, onClose);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    rename.mutate(String(new FormData(event.currentTarget).get("name")));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
        rename.reset();
      }}
    >
      <DialogContent title={t("renameTitle", { name: series.name })}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label={t("name")}
            name="name"
            defaultValue={series.name}
            autoComplete="off"
            maxLength={100}
            autoFocus
            required
          />
          <FormError>
            {rename.error &&
              (rename.error instanceof ApiError &&
              rename.error.code === "series_exists"
                ? t("exists")
                : errorMessage(rename.error))}
          </FormError>
          <DialogFooter>
            <Button type="submit" pending={rename.isPending}>
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
