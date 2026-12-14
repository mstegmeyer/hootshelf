import type { LocationNode } from "../../data/locations.ts";

/**
 * Every location that `excludeId` (or its contents) may move into: all other
 * locations except itself and anything inside it, at any depth.
 */
export function validTargets(
  locations: readonly LocationNode[],
  excludeId?: string,
): LocationNode[] {
  if (!excludeId) return [...locations];
  const excluded = new Set([excludeId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of locations) {
      if (
        node.parentId &&
        excluded.has(node.parentId) &&
        !excluded.has(node.id)
      ) {
        excluded.add(node.id);
        grew = true;
      }
    }
  }
  return locations.filter((node) => !excluded.has(node.id));
}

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
