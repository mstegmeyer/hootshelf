import { latestPlaces } from "@hootshelf/core";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";
import { onSessionReset } from "../session/session.ts";

const key = "places.latest";

let latest = JSON.parse(Storage.getItemSync(key) ?? "[]") as string[];
const listeners = new Set<() => void>();

const show = (ids: string[]) => {
  latest = ids;
  for (const listener of listeners) listener();
};

export const latestPlaceIds = () => latest;

/** No place is not remembered: it is always offered where it is an answer. */
export function rememberPlace(locationId: string | null) {
  const ids = latestPlaces(latest, locationId);
  Storage.setItemSync(key, JSON.stringify(ids));
  show(ids);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useLatestPlaces = () =>
  useSyncExternalStore(subscribe, latestPlaceIds);

onSessionReset(() => {
  Storage.removeItemSync(key);
  show([]);
});
