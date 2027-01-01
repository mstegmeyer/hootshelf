import { homeOf } from "@hootshelf/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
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
import { useLocationErrorMessage } from "./location-error-message";
import { LocationSelect } from "./location-select";
import { type LocationNode, locationsQuery } from "./queries";

export type RowDialogProps = {
  node: LocationNode;
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
};

/**
 * Asks whether to delete the location. When it holds books or other
 * locations, they move to the location picked here, by default its parent.
 */
export function DeleteLocationDialog({
  node,
  onClose,
  returnFocus,
  childCount,
  onDeleted,
}: RowDialogProps & {
  childCount: number;
  onDeleted: (movedTo: string | null) => Promise<unknown>;
}) {
  const { t } = useTranslation(["locations", "places", "common"]);
  const [target, setTarget] = useState(node.parentId ?? "");
  const targetRef = useRef<HTMLButtonElement>(null);
  const errorMessage = useLocationErrorMessage();
  const toast = useToast();
  const holds = node.bookCount > 0 || childCount > 0;
  const { data: locations = [] } = useQuery(locationsQuery);
  // "Without a place" would put the places inside on top, beside the home.
  const home = homeOf(locations);
  const staysInHome = childCount > 0 && node.parentId === home?.id;
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.locations[":id"].$delete({
          param: { id: node.id },
          query: holds ? { moveContentsTo: target || "nowhere" } : {},
        }),
      ),
    onSuccess: async () => {
      onClose();
      toast({ message: t("deleted", { name: node.name }) });
      await onDeleted(holds ? target || null : null);
    },
  });

  const books = t("bookCount", { count: node.bookCount });
  const inside = t("locationCount", { count: childCount });
  const contents =
    node.bookCount > 0 && childCount > 0
      ? t("contentsBoth", { books, locations: inside })
      : node.bookCount > 0
        ? books
        : inside;

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        title={t("deleteTitle", { name: node.name })}
        initialFocus={holds ? targetRef : undefined}
        returnFocus={returnFocus}
      >
        {holds ? (
          <LocationSelect
            ref={targetRef}
            label={
              childCount > 0
                ? t("deleteMoveTo", { contents })
                : t("places:deleteBooks", { count: node.bookCount })
            }
            noneLabel={staysInHome ? undefined : t("noLocation")}
            exclude={node.id}
            value={target}
            onChange={setTarget}
          />
        ) : (
          <p className="text-sm">{t("deleteText")}</p>
        )}
        <FormError>{remove.error && errorMessage(remove.error)}</FormError>
        <DialogFooter>
          <Button
            variant="danger"
            pending={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {t("deleteSubmit")}
          </Button>
          <DialogClose asChild>
            <Button variant="secondary">{t("common:form.cancel")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Moves every book standing in the location to another one in one step. */
export function MoveBooksDialog({
  node,
  onClose,
  returnFocus,
  hasChildren,
  onMoved,
}: RowDialogProps & {
  hasChildren: boolean;
  onMoved: () => Promise<unknown>;
}) {
  const { t } = useTranslation(["locations", "common"]);
  const [target, setTarget] = useState(node.parentId ?? "");
  const targetRef = useRef<HTMLButtonElement>(null);
  const errorMessage = useLocationErrorMessage();
  const toast = useToast();
  const move = useMutation({
    mutationFn: () =>
      unwrap(
        api.locations[":id"]["move-books"].$post({
          param: { id: node.id },
          json: { to: target || null },
        }),
      ),
    onSuccess: async ({ moved }) => {
      onClose();
      toast({ message: t("booksMoved", { count: moved }) });
      await onMoved();
    },
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        title={t("moveBooksTitle", { name: node.name })}
        initialFocus={targetRef}
        returnFocus={returnFocus}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            move.mutate();
          }}
        >
          <LocationSelect
            ref={targetRef}
            label={t("moveBooksTo")}
            noneLabel={t("noLocation")}
            exclude={node.id}
            value={target}
            onChange={setTarget}
          />
          {hasChildren && (
            <p className="text-[13px] text-ink-muted leading-5">
              {t("moveBooksChildren")}
            </p>
          )}
          <FormError>{move.error && errorMessage(move.error)}</FormError>
          <DialogFooter>
            <Button type="submit" pending={move.isPending}>
              {t("moveBooksSubmit")}
            </Button>
            <DialogClose asChild>
              <Button variant="secondary">{t("common:form.cancel")}</Button>
            </DialogClose>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
