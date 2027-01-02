import { fold } from "@hootshelf/core";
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
