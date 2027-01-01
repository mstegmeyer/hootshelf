import type { LocationNode } from "../../data/locations.ts";
import { homeOf } from "../../data/shelves.ts";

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
 * Where "to the top" takes a place now in `parentId`. With a home that is into
 * the home, as a second place on top would end its being one; null where it is
 * a room of it already.
 */
export function topEntry(
  places: readonly { id: string; parentId: string | null }[],
  parentId: string | null,
) {
  const home = homeOf(places);
  if (!home) return { to: null, own: false };
  return parentId === home.id || parentId === null
    ? null
    : { to: home.id, own: true };
}
