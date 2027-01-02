import { fold } from "@hootshelf/core";
import type { LocationNode } from "../../data/locations.ts";
import { homeOf } from "../../data/shelves.ts";

/** The place of this name in `parentId`, however it is written. */
export const placeNamed = <T extends { parentId: string | null; name: string }>(
  places: readonly T[],
  parentId: string | null,
  name: string,
) =>
  places.find(
    (place) => place.parentId === parentId && fold(place.name) === fold(name),
  );

/** Number of locations sitting directly inside `id`. */
export function directChildCount(
  locations: readonly LocationNode[],
  id: string,
): number {
  let count = 0;
  for (const node of locations) {
    if (node.parentId === id) count += 1;
  }
  return count;
}

/**
 * Whether a deleted place's contents may be left without a place. The places
 * inside a room of the home would then stand on top beside it.
 */
export function mayGoNowhere(
  places: readonly { id: string; parentId: string | null }[],
  id: string,
) {
  const home = homeOf(places);
  const inHome =
    !!home && places.find((place) => place.id === id)?.parentId === home.id;
  return !inHome || !places.some((place) => place.parentId === id);
}

/**
 * Where "to the top" takes a place. With a home that is into the home, as a
 * second place on top would end its being one; null where it is a room of it
 * already, or where leaving its room would end the home too.
 */
export function topEntry(
  places: readonly { id: string; parentId: string | null }[],
  id: string,
) {
  const home = homeOf(places);
  if (!home) return { to: null, own: false };
  const parentId = places.find((place) => place.id === id)?.parentId ?? null;
  if (parentId === home.id || parentId === null) return null;
  const moved = places.map((place) =>
    place.id === id ? { ...place, parentId: home.id } : place,
  );
  return homeOf(moved) ? { to: home.id, own: true } : null;
}
