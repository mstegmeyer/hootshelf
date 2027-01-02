/**
 * The only place on top is the home, whose places are the rooms, once one of
 * them has places of its own. Until then it is a room with its shelves, so that
 * the next room stands beside it.
 */
export function homeOf<T extends { id: string; parentId: string | null }>(
  places: readonly T[],
): T | undefined {
  const [only, ...others] = places.filter(({ parentId }) => parentId === null);
  if (!only || others.length > 0) return undefined;
  const inIt = new Set(
    places.filter(({ parentId }) => parentId === only.id).map(({ id }) => id),
  );
  return places.some(({ parentId }) => inIt.has(parentId ?? ""))
    ? only
    : undefined;
}
