import { fold, homeOf } from "@hootshelf/core";
import type { LocationNode } from "../../data/locations.ts";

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
