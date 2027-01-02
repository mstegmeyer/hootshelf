import { topEntry } from "@hootshelf/core";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { listLocations } from "../../data/locations.ts";
import { listChecks } from "../../data/shelf-check.ts";
import { copiesAt, type Room, type Shelf } from "../../data/shelves.ts";
import { localDb } from "../../local-db.ts";
import { useLocationError } from "../locations/location-error.ts";
import { changePlace } from "../locations/place-changes.ts";
import { directChildCount } from "../locations/targets.ts";
import { callServer, errorCode } from "../server/call.ts";
import { type MenuAction, showActionMenu } from "../shell/action-menu";
import { showSnackbar } from "../shell/snackbar.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { useHeld } from "../sync/held.ts";
import { refreshCopy, useServerReachable } from "../sync/refresh.ts";
import { useMoveCopies } from "./use-move-copies.ts";

/** What the "…" of a room's heading and of a shelf offer. */
export function useShelfMenus(onRename: (locationId: string) => void) {
  const { t } = useTranslation([
    "places",
    "locations",
    "library",
    "shelf-check",
    "sync",
    "common",
  ]);
  const reachable = useServerReachable();
  const locationError = useLocationError();
  const pick = usePickSheet();
  const moveCopies = useMoveCopies();
  const { hold } = useHeld();

  const moveAll = (id: string): MenuAction[] => {
    const count = copiesAt(localDb, id).length;
    if (count === 0) return [];
    return [
      {
        label: t("moveAll", { count }),
        onPress: () =>
          pick({
            kind: "place",
            title: t("moveTo"),
            value: id,
            noneLabel: t("library:shelves.withoutPlace"),
            allowNew: true,
            onPick: (to) =>
              moveCopies(
                copiesAt(localDb, id).map((copyId) => ({
                  copyId,
                  from: id,
                  to,
                })),
              ),
          }),
      },
    ];
  };

  const movePlace = (id: string, title: string) => {
    const places = listLocations(localDb);
    const parentId = places.find((place) => place.id === id)?.parentId ?? null;
    const top = topEntry(places, id);
    pick({
      kind: "place",
      title,
      value: parentId,
      noneLabel: top
        ? t(top.own ? "ownRoom" : "locations:topLevel")
        : undefined,
      exclude: id,
      allowNew: false,
      onPick: (to) => {
        changePlace(id, { parentId: to ?? top?.to ?? null }).catch(
          (error: Error) =>
            showSnackbar({ message: locationError(error), tone: "error" }),
        );
      },
    });
  };

  /**
   * An empty place goes with "Undo". One that holds books or places asks where
   * they go, as the server does not delete it without.
   */
  const remove = (id: string, name: string) => {
    const places = listLocations(localDb);
    const holds =
      (places.find((place) => place.id === id)?.bookCount ?? 0) > 0 ||
      directChildCount(places, id) > 0;
    if (holds) {
      router.push({ pathname: "/delete-location", params: { id } });
      return;
    }
    hold({
      keys: [`place:${id}`],
      name,
      message: t("locations:deleted", { name }),
      send: () =>
        callServer((api) =>
          api.locations[":id"].$delete({ param: { id }, query: {} }),
        ),
      refresh: refreshCopy,
      errorMessage: (error) =>
        errorCode(error) === "location_not_empty"
          ? t("notEmpty")
          : locationError(error),
    });
  };

  const show = (title: string, actions: MenuAction[]) =>
    showActionMenu({
      title,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions,
    });

  const placeActions = (
    id: string,
    name: string,
    moveLabel: string,
  ): MenuAction[] => [
    {
      label: t("rename"),
      disabled: !reachable,
      onPress: () => onRename(id),
    },
    {
      label: moveLabel,
      disabled: !reachable,
      onPress: () => movePlace(id, moveLabel),
    },
    {
      label: t("delete"),
      destructive: true,
      disabled: !reachable,
      onPress: () => remove(id, name),
    },
  ];

  return {
    room({ locationId: id, name }: Room) {
      const checking = listChecks(localDb).some(
        (check) => check.locationId === id,
      );
      show(name, [
        {
          label: t(checking ? "shelf-check:continue" : "shelf-check:menu"),
          onPress: () =>
            router.push({
              pathname: checking ? "/shelf-check" : "/start-check",
              params: { id },
            }),
        },
        ...placeActions(id, name, t("moveRoom")),
      ]);
    },
    /** The row of what lies about in a room is the room's, not a shelf. */
    shelf({ locationId: id, name, loose }: Shelf, title: string) {
      show(title, [
        ...moveAll(id),
        ...(loose ? [] : placeActions(id, name, t("moveShelf"))),
      ]);
    },
  };
}
