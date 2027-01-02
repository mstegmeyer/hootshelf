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
