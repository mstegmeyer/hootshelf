import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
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
import { SelectField } from "../../components/ui/select";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { LocationSelect } from "../locations/location-select";
import { NewPlaceButton } from "../locations/new-place-button";
import { type BookDetail, type CopyDetail, refreshCatalogue } from "./queries";

const formats = ["paperback", "hardcover", "other"] as const;

/** The format as the API takes it: null for "Not specified". */
export const copyFormat = (value: string) =>
  formats.find((f) => f === value) ?? null;

/** "Format": not specified, or one of the copy formats. */
export function CopyFormatSelect(
  props: Omit<ComponentProps<"select">, "children">,
) {
  const { t } = useTranslation("books");
  return (
    <SelectField label={t("copies.format")} {...props}>
      <option value="">{t("copies.unknownFormat")}</option>
      {formats.map((f) => (
        <option key={f} value={f}>
          {t(`copies.formats.${f}`)}
        </option>
      ))}
    </SelectField>
  );
}

/** "Location" of a copy, with "New place…" beside it. */
function CopyLocationField({
  value,
  onChange,
}: {
  value: string;
  onChange: (locationId: string) => void;
}) {
  const { t } = useTranslation("books");
  return (
    <div className="flex items-end gap-2">
      <LocationSelect
        label={t("copies.location")}
        noneLabel={t("copies.noLocation")}
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1"
      />
      <NewPlaceButton onCreated={onChange} />
    </div>
  );
}

function useCopyDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  return {
    open,
    setOpen,
    done: async () => {
      await refreshCatalogue(queryClient);
      setOpen(false);
    },
  };
}

export function AddCopyDialog({
  book,
  trigger,
}: {
  book: BookDetail;
  trigger: ReactNode;
}) {
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const dialog = useCopyDialog();
  const [locationId, setLocationId] = useState("");
  const [format, setFormat] = useState("");
  const add = useMutation({
    mutationFn: () =>
      unwrap(
        api.books[":id"].copies.$post({
          param: { id: book.id },
          json: {
            locationId: locationId || null,
            format: copyFormat(format),
          },
        }),
      ),
    onSuccess: dialog.done,
  });

  const openChange = (next: boolean) => {
    dialog.setOpen(next);
    if (!next) return;
    setLocationId("");
    setFormat("");
    add.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate();
  };

  return (
    <Dialog open={dialog.open} onOpenChange={openChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={t("copies.addTitle")}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <CopyLocationField value={locationId} onChange={setLocationId} />
          <CopyFormatSelect
            value={format}
            onChange={(event) => setFormat(event.target.value)}
          />
          <FormError>
            {add.error ? errorMessage(add.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" disabled={add.isPending}>
              {t("copies.addSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MoveCopyDialog({
  book,
  copy,
  trigger,
}: {
  book: BookDetail;
  copy: CopyDetail;
  trigger: ReactNode;
}) {
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const dialog = useCopyDialog();
  const [locationId, setLocationId] = useState(copy.location?.id ?? "");
  const move = useMutation({
    mutationFn: () =>
      unwrap(
        api.books[":id"].copies[":copyId"].$patch({
          param: { id: book.id, copyId: copy.id },
          json: { locationId: locationId || null },
        }),
      ),
    onSuccess: dialog.done,
  });

  const openChange = (next: boolean) => {
    dialog.setOpen(next);
    if (!next) return;
    setLocationId(copy.location?.id ?? "");
    move.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    move.mutate();
  };

  return (
    <Dialog open={dialog.open} onOpenChange={openChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={t("copies.moveTitle")}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <CopyLocationField value={locationId} onChange={setLocationId} />
          <FormError>
            {move.error ? errorMessage(move.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" disabled={move.isPending}>
              {t("copies.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveCopyDialog({
  book,
  copy,
  trigger,
}: {
  book: BookDetail;
  copy: CopyDetail;
  trigger: ReactNode;
}) {
  const { t } = useTranslation(["books", "common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const errorMessage = useErrorMessage();
  const dialog = useCopyDialog();
  const navigate = useNavigate();
  const toast = useToast();
  const last = book.copies.length === 1 && book.files.length === 0;
  const remove = useMutation({
    mutationFn: (_: { last: boolean }) =>
      unwrap(
        api.books[":id"].copies[":copyId"].$delete({
          param: { id: book.id, copyId: copy.id },
        }),
      ),
    onSuccess: async ({ bookKept, bookInLibrary }, { last }) => {
      if (!bookKept) await navigate({ to: "/library", replace: true });
      toast({
        message: !bookKept
          ? t("copies.removedBook", { title: book.title })
          : last && bookInLibrary
            ? t("remove.stays", { title: book.title })
            : t("copies.removedCopy"),
      });
      await dialog.done();
    },
  });

  const openChange = (next: boolean) => {
    dialog.setOpen(next);
    if (!next) return;
    remove.reset();
  };

  return (
    <Dialog open={dialog.open} onOpenChange={openChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title={t("copies.removeTitle")}
        describedBy={textId}
        initialFocus={cancel}
      >
        <p id={textId} className="text-sm">
          {last ? t("copies.removeLast") : t("copies.removeOne")}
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
            {t("copies.removeSubmit")}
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
