import { formatPath } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listLocations } from "../../data/locations.ts";
import { homeOf } from "../../data/shelves.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useLocationError } from "../locations/location-error.ts";
import { addPlace } from "../locations/place-changes.ts";
import { NoFold, PlaceTree } from "../locations/place-tree.tsx";
import { placeNamed } from "../locations/targets.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { ListRow } from "../shell/list-row.tsx";
import { type PickRequest, placesToPick } from "../shell/picker-handover.ts";
import { RefusalText } from "../shell/sheet.tsx";
import { useHeld } from "../sync/held.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { rememberPlace, useLatestPlaces } from "./latest-places.ts";
import { GroupTitle, PickFrame } from "./pick-frame.tsx";

export function PlacePicker({
  request,
  answer,
}: {
  request: PickRequest & { kind: "place" };
  /** Runs `deliver` unless the opener is gone. */
  answer: (deliver: () => void) => void;
}) {
  const { t } = useTranslation(["locations", "places"]);
  const { has } = useHeld();
  const all = useLocalData(listLocations).filter(
    ({ id }) => !has(`place:${id}`),
  );
  const places = placesToPick(all, request);
  const latest = useLatestPlaces().flatMap(
    (id) => places.find((place) => place.id === id) ?? [],
  );
  const [search, setSearch] = useState("");
  const [unfolded, setUnfolded] = useState<string | null>(null);
  const searching = search.trim() !== "";
  const choose = (id: string | null) => {
    rememberPlace(id);
    answer(() => request.onPick(id));
    router.back();
  };

  return (
    <PickFrame
      title={request.title}
      subtitle={request.subtitle}
      findLabel={t("find")}
      onSearch={setSearch}
    >
      {!searching && request.within === undefined && latest.length > 0 && (
        <>
          <GroupTitle>{t("locations:latest")}</GroupTitle>
          {latest.map((place) => (
            <ListRow
              key={place.id}
              label={place.name}
              detail={formatPath(place.path.slice(0, -1)) || undefined}
              selected={place.id === request.value}
              onPress={() => choose(place.id)}
            />
          ))}
          <GroupTitle>{t("places:all")}</GroupTitle>
        </>
      )}
      {request.noneLabel !== undefined && !searching && (
        <ListRow
          label={request.noneLabel}
          selected={request.value === null}
          aside={<NoFold />}
          onPress={() => choose(null)}
        />
      )}
      <PlaceTree
        places={places}
        value={request.value}
        search={search}
        unfolded={request.within !== undefined}
        onChoose={choose}
        onUnfold={setUnfolded}
      />
      {request.allowNew && searching && (
        <NewPlace
          name={search.trim()}
          places={places}
          homeId={homeOf(all)?.id ?? null}
          openId={unfolded}
          onAdded={choose}
        />
      )}
    </PickFrame>
  );
}

/**
 * Adds what was searched for: inside the place unfolded last, else in the home,
 * else on top as a room of its own. Not offered where that already holds a
 * place of the name.
 */
function NewPlace({
  name,
  places,
  homeId,
  openId,
  onAdded,
}: {
  name: string;
  places: readonly { id: string; parentId: string | null; name: string }[];
  homeId: string | null;
  openId: string | null;
  onAdded: (id: string) => void;
}) {
  const { t } = useTranslation("places");
  const locationError = useLocationError();
  const reachable = useServerReachable();
  const parent =
    places.find(({ id }) => id === openId) ??
    places.find(({ id }) => id === homeId);
  const parentId = parent?.id ?? null;
  const add = useMutation({
    mutationFn: () => addPlace(name, parentId),
  });
  const taken = placeNamed(places, parentId, name) !== undefined;
  if (taken) return null;

  return (
    <>
      <ListRow
        role="button"
        icon="plus"
        label={t("addNamed", { name })}
        detail={parent?.name ?? t("ownRoom")}
        disabled={!reachable || add.isPending}
        // Given here and not above: this one is not called once the picker is
        // gone, where choosing would close the page below it.
        onPress={() => add.mutate(undefined, { onSuccess: onAdded })}
      />
      {!reachable && <NeedsServerHint />}
      <RefusalText message={add.error ? locationError(add.error) : null} />
    </>
  );
}
