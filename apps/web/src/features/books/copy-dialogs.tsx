import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { Pill } from "../../components/ui/pill";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { rememberPlace } from "../locations/latest";
import { LocationSelect } from "../locations/location-select";
import type { NewPlace } from "../locations/new-place";
import { type BookDetail, type CopyDetail, refreshCatalogue } from "./queries";

const formats = ["paperback", "hardcover", "other"] as const;

/** The format as the API takes it: null for "Not specified". */
export const copyFormat = (value: string) =>
  formats.find((f) => f === value) ?? null;

/**
 * "Format" of a copy; pressing the chosen one again leaves it not specified,
 * the empty value.
 */
export function CopyFormatPills({
  value,
  onChange,
}: {
  value: string;
  onChange: (format: string) => void;
}) {
  const { t } = useTranslation("books");
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold text-[13px] leading-[18px]">
        {t("copies.format")}
      </legend>
      <div className="flex flex-wrap gap-2">
        {formats.map((f) => (
          <Pill
            key={f}
            pressed={value === f}
            onClick={(event) => {
              onChange(value === f ? "" : f);
              // A choice is input to the form around it.
              event.currentTarget.dispatchEvent(
                new Event("input", { bubbles: true }),
              );
            }}
          >
            {t(`copies.formats.${f}`)}
          </Pill>
        ))}
      </div>
    </fieldset>
  );
}

function CopyLocationField({
  newPlace,
  value,
  onChange,
}: {
  newPlace: NewPlace;
  value: string;
  onChange: (locationId: string) => void;
}) {
  const { t } = useTranslation("books");
  return (
    <LocationSelect
      newPlace={newPlace}
      label={t("copies.location")}
      noneLabel={t("copies.noLocation")}
      autoFocus
      value={value}
      onChange={onChange}
    />
  );
}

/** The place to save in: one still being made counts as chosen. */
const savedPlace = async (newPlace: NewPlace, chosen: string) =>
  (await newPlace.current) ?? (chosen || null);

/** After a change to the copies: the page loads it, then the dialog closes. */
function useCopiesChanged(onClose: () => void) {
  const queryClient = useQueryClient();
  return async () => {
    await refreshCatalogue(queryClient);
    onClose();
  };
}

const closeOn = (onClose: () => void) => (open: boolean) => {
  if (!open) onClose();
};

export function AddCopyDialog({
  book,
  onClose,
}: {
  book: BookDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const done = useCopiesChanged(onClose);
  const [locationId, setLocationId] = useState("");
  const [format, setFormat] = useState("");
  const newPlace: NewPlace = useRef(undefined);
  const add = useMutation({
    mutationFn: async () => {
      const place = await savedPlace(newPlace, locationId);
      await unwrap(
        api.books[":id"].copies.$post({
          param: { id: book.id },
          json: { locationId: place, format: copyFormat(format) },
        }),
      );
      rememberPlace(place);
    },
    onSuccess: done,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate();
  };

  return (
    <Dialog open onOpenChange={closeOn(onClose)}>
      <DialogContent title={t("copies.addTitle")}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <CopyLocationField
            newPlace={newPlace}
            value={locationId}
            onChange={setLocationId}
          />
          <CopyFormatPills value={format} onChange={setFormat} />
          <FormError>
            {add.error ? errorMessage(add.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" pending={add.isPending}>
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
  onClose,
}: {
  book: BookDetail;
  copy: CopyDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const done = useCopiesChanged(onClose);
  const [locationId, setLocationId] = useState(copy.location?.id ?? "");
  const newPlace: NewPlace = useRef(undefined);
  const move = useMutation({
    mutationFn: async () => {
      const place = await savedPlace(newPlace, locationId);
      await unwrap(
        api.books[":id"].copies[":copyId"].$patch({
          param: { id: book.id, copyId: copy.id },
          json: { locationId: place },
        }),
      );
      rememberPlace(place);
    },
    onSuccess: done,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    move.mutate();
  };

  return (
    <Dialog open onOpenChange={closeOn(onClose)}>
      <DialogContent title={t("copies.moveTitle")}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <CopyLocationField
            newPlace={newPlace}
            value={locationId}
            onChange={setLocationId}
          />
          <FormError>
            {move.error ? errorMessage(move.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" pending={move.isPending}>
              {t("copies.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
