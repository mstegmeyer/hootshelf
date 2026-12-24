import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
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
import { queryKeys } from "../../lib/query-keys";
import { useLocationErrorMessage } from "./location-error-message";
import { LocationSelect } from "./location-select";
import type { LocationNode } from "./queries";

/**
 * Adds a location and hands its id to `onCreated`. With a fixed `parent` it
 * goes inside that one; otherwise an "Inside" field lets it go anywhere.
 */
export function AddLocationDialog({
  parent,
  trigger,
  onCreated,
  open: controlledOpen,
  onOpenChange,
  returnFocus,
  closeFocus,
}: {
  parent?: LocationNode;
  trigger?: ReactNode;
  onCreated?: (id: string) => void;
  /** For a dialog opened from a menu, which has no trigger of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  returnFocus?: () => HTMLElement | null;
  closeFocus?: () => HTMLElement | null;
}) {
  const { t } = useTranslation(["locations", "common"]);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const [parentId, setParentId] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const errorMessage = useLocationErrorMessage();

  const create = useMutation({
    mutationFn: (name: string) =>
      unwrap(
        api.locations.$post({
          json: { name, parentId: parent?.id ?? (parentId || undefined) },
        }),
      ),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.locations.all,
      });
      setOpen(false);
      onCreated?.(created.id);
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Opened from another dialog's form, this one is inside it in React's
    // tree, where the submit would bubble on to that form.
    event.stopPropagation();
    create.mutate(String(new FormData(event.currentTarget).get("name")));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setParentId("");
        create.reset();
      }}
    >
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        title={
          parent ? t("addInsideTitle", { name: parent.name }) : t("addTitle")
        }
        initialFocus={nameRef}
        returnFocus={returnFocus}
        closeFocus={closeFocus}
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label={t("name")}
            name="name"
            autoComplete="off"
            maxLength={100}
            ref={nameRef}
            required
          />
          {!parent && (
            <LocationSelect
              label={t("inside")}
              noneLabel={t("nowhere")}
              value={parentId}
              onChange={(event) => setParentId(event.target.value)}
            />
          )}
          <FormError>
            {create.error ? errorMessage(create.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" disabled={create.isPending}>
              {t("addSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
