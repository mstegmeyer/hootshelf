import { fold } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import type { RefObject } from "react";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { useLocationErrorMessage } from "./location-error-message";
import { locationsQuery } from "./queries";

let making: { key: string; place: Promise<string> } | undefined;

/**
 * The place still being made for one field, which a save of that field waits
 * for. Another choice there, or the field going away, empties it.
 */
export type NewPlace = RefObject<Promise<string> | undefined>;

/**
 * Makes a place and gives its id: once, however often it is asked for, and the
 * one already there where the name is taken.
 */
export function useCreatePlace() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useLocationErrorMessage();

  const create = async (name: string, parentId: string | null) => {
    const places = await queryClient.fetchQuery(locationsQuery);
    const there = places.find(
      (place) => place.parentId === parentId && fold(place.name) === fold(name),
    );
    if (there) return there.id;
    const created = await unwrap(
      api.locations.$post({
        json: { name, parentId: parentId ?? undefined },
      }),
    );
    await queryClient.invalidateQueries({ queryKey: queryKeys.locations.all });
    return created.id;
  };

  return (name: string, parentId: string | null) => {
    const key = JSON.stringify([parentId, fold(name)]);
    if (making?.key === key) return making.place;
    const place = create(name, parentId).finally(() => {
      if (making?.place === place) making = undefined;
    });
    making = { key, place };
    place.catch((error: Error) =>
      toast({ message: errorMessage(error), tone: "error" }),
    );
    return place;
  };
}
