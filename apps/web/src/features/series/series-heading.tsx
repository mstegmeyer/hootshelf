import { MoreHorizontal } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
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
import { ApiError } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { type Series, useDeleteSeries, useRenameSeries } from "./queries";

/** The name of the series the library is filtered by, with rename and delete. */
export function SeriesHeading({
  series,
  onDeleted,
}: {
  series: Series;
  onDeleted: () => void;
}) {
  const { t } = useTranslation("series");
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const close = () => setDialog(null);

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
          <DropdownMenuItem onSelect={() => setDialog("rename")}>
            {t("rename")}
          </DropdownMenuItem>
          {series.bookCount === 0 && (
            <DropdownMenuItem onSelect={() => setDialog("delete")}>
              {t("delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameDialog
        series={series}
        open={dialog === "rename"}
        onClose={close}
      />
      <DeleteDialog
        series={series}
        open={dialog === "delete"}
        onClose={close}
        onDeleted={onDeleted}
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
            <Button type="submit" disabled={rename.isPending}>
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  series,
  open,
  onClose,
  onDeleted,
}: {
  series: Series;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation(["series", "common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const errorMessage = useErrorMessage();
  const remove = useDeleteSeries(series.id, () => {
    onClose();
    onDeleted();
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
        remove.reset();
      }}
    >
      <DialogContent
        title={t("deleteTitle", { name: series.name })}
        initialFocus={cancel}
      >
        <FormError>
          {remove.error &&
            (remove.error instanceof ApiError &&
            remove.error.code === "series_not_empty"
              ? t("notEmpty")
              : errorMessage(remove.error))}
        </FormError>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {t("deleteSubmit")}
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
