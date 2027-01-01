import { homeOf, placesOutside, topEntry } from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, MapPin } from "lucide-react";
import { type Ref, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import {
  EditInPlace,
  type EditInPlaceHandle,
} from "../../components/ui/edit-in-place";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { outlivesPage } from "../../lib/page-left";
import { invalidate } from "../../lib/query-keys";
import { useLocationErrorMessage } from "../locations/location-error-message";
import { PlaceList } from "../locations/place-list";
import { type LocationNode, locationsQuery } from "../locations/queries";

const maxPlaceName = 100;

export const placeMenuId = (placeId: string) => `place-menu-${placeId}`;
/** The row of what lies about in a room has a menu beside the room's. */
export const looseMenuId = (placeId: string) => `place-menu-loose-${placeId}`;

/** What the "…" of a place offers; an absent entry is left out. */
export type PlaceActions = {
  rename?: () => void;
  addInside?: () => void;
  move?: () => void;
  moveBooks?: () => void;
  remove?: () => void;
};

export function PlaceMenu({
  name,
  isRoom,
  bookCount,
  actions,
  id,
}: {
  /** The place's whole name, which tells two "Shelf 1" apart. */
  name: string;
  isRoom: boolean;
  bookCount: number;
  actions: PlaceActions;
  id: string;
}) {
  const { t } = useTranslation(["locations", "places"]);
  // Run once the menu is closed: before that it keeps the focus to itself.
  const chosen = useRef<() => void>(undefined);
  const item = (label: string, run?: () => void, className?: string) =>
    run && (
      <DropdownMenuItem
        className={className}
        onSelect={() => {
          chosen.current = run;
        }}
      >
        {label}
      </DropdownMenuItem>
    );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={id}
        aria-label={t("menu", { name })}
        className="ml-auto flex size-10 shrink-0 cursor-pointer touch:size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-chip hover:text-ink"
      >
        <Ellipsis aria-hidden size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          const run = chosen.current;
          if (!run) return;
          chosen.current = undefined;
          event.preventDefault();
          run();
        }}
      >
        {item(t("places:rename"), actions.rename)}
        {item(t("addInside"), actions.addInside)}
        {item(t(isRoom ? "places:moveRoom" : "places:moveShelf"), actions.move)}
        {item(t("places:moveAll", { count: bookCount }), actions.moveBooks)}
        {item(
          t("places:delete"),
          actions.remove,
          "text-danger data-[highlighted]:text-danger",
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The name of a place, which becomes a field on a press. */
export function PlaceName({
  place,
  path,
  ref,
}: {
  place: LocationNode;
  /** The whole name, which tells two "Shelf 1" apart. */
  path: string;
  ref: Ref<EditInPlaceHandle>;
}) {
  const { t } = useTranslation("locations");
  const queryClient = useQueryClient();
  const errorMessage = useLocationErrorMessage();
  const label = t("renameNamed", { name: path });
  return (
    <EditInPlace
      ref={ref}
      value={place.name}
      label={label}
      pressLabel={label}
      maxLength={maxPlaceName}
      emptyMessage={t("nameEmpty")}
      save={async (name) => {
        await unwrap(
          api.locations[":id"].$patch(
            { param: { id: place.id }, json: { name } },
            outlivesPage,
          ),
        );
        await invalidate(queryClient, "locations");
      }}
      reason={(error) => errorMessage(error as Error)}
      // As wide as its heading and what it reaches past it on both sides.
      className="-mx-1 max-w-[calc(100%+0.5rem)] px-1 touch:min-h-11"
    />
  );
}

/** An empty heading with its field open. Left empty, it goes away. */
export function NewPlaceRow({
  parentId,
  onDone,
}: {
  parentId: string | null;
  /** With the new place's id, or without one where none was made. */
  onDone: (hadFocus: boolean, id?: string) => void;
}) {
  const { t } = useTranslation("locations");
  const queryClient = useQueryClient();
  const errorMessage = useLocationErrorMessage();
  /** A ref: the close after the save is the one of before it. */
  const made = useRef<string>(undefined);
  const { data: places = [] } = useQuery(locationsQuery);
  // The save goes on while its shelf already stands there. Hiding all of it
  // would take the field's focus.
  const hasArrived = places.some(({ id }) => id === made.current);
  return (
    <div
      className={cn(
        "flex basis-full items-center gap-3",
        hasArrived && "sr-only",
      )}
    >
      <MapPin aria-hidden size={19} className="shrink-0" />
      <h2 className="min-w-0 max-w-md flex-1 font-semibold font-serif text-[21px] leading-7">
        <EditInPlace
          value=""
          label={t("name")}
          pressLabel={t("name")}
          maxLength={maxPlaceName}
          emptyMessage={t("nameEmpty")}
          save={async (name) => {
            const created = await unwrap(
              api.locations.$post(
                { json: { name, parentId: parentId ?? undefined } },
                outlivesPage,
              ),
            );
            made.current = created.id;
            await invalidate(queryClient, "locations");
          }}
          reason={(error) => errorMessage(error as Error)}
          startOpen
          onClose={(hadFocus) => onDone(hadFocus, made.current)}
        />
      </h2>
    </div>
  );
}

/** Where a place goes, with all that is in it. */
export function MovePlaceDialog({
  place,
  locations,
  onClose,
  onMoved,
  returnFocus,
}: {
  place: LocationNode;
  locations: LocationNode[];
  onClose: () => void;
  onMoved: () => Promise<void>;
  returnFocus: () => HTMLElement | null;
}) {
  const { t } = useTranslation(["locations", "places"]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useLocationErrorMessage();
  const home = homeOf(locations);
  const top = topEntry(locations, place.id);
  // The home is never named: its places are the rooms.
  const targets = placesOutside(locations, place.id)
    .filter(({ id }) => id !== home?.id)
    .map((other) =>
      home && other.parentId === home.id ? { ...other, parentId: null } : other,
    );
  const title = t(
    place.parentId === (home?.id ?? null)
      ? "places:moveRoom"
      : "places:moveShelf",
  );

  const move = async (to: string) => {
    onClose();
    const parentId = to || (top?.to ?? null);
    if (parentId === place.parentId) return;
    try {
      await unwrap(
        api.locations[":id"].$patch({
          param: { id: place.id },
          json: { parentId },
        }),
      );
      await invalidate(queryClient, "locations");
      await onMoved();
    } catch (error) {
      toast({ message: errorMessage(error as Error), tone: "error" });
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent title={title} returnFocus={returnFocus}>
        <PlaceList
          inline
          label={title}
          places={targets}
          chosen={place.parentId === home?.id ? "" : (place.parentId ?? "")}
          none={
            top
              ? { label: t(top.own ? "places:ownRoom" : "topLevel") }
              : undefined
          }
          onChoose={(id) => void move(id)}
        />
      </DialogContent>
    </Dialog>
  );
}
