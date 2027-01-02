/** The genres that books have and then those none has yet, each by name. */
export function genreGroups<T extends { label: string; bookCount: number }>(
  genres: T[],
  compare: (a: string, b: string) => number,
): { used: T[]; unused: T[] } {
  const sorted = [...genres].sort((a, b) => compare(a.label, b.label));
  return {
    used: sorted.filter((genre) => genre.bookCount > 0),
    unused: sorted.filter((genre) => genre.bookCount === 0),
  };
}

export type Places = { used: string[]; unused: string[] };

/**
 * `genreGroups` for a page that stays open: nothing moves under a field being
 * typed in. A genre keeps the place it was given in `before`, and a new one
 * takes its place by name, or the end of its group while `isTyping`.
 */
export function placeGenres<
  T extends { id: string; label: string; bookCount: number },
>(
  before: Places | null,
  genres: T[],
  compare: (a: string, b: string) => number,
  isTyping: () => boolean,
): Places {
  const { used, unused } = genreGroups(genres, compare);
  const ids = (listed: T[]) => listed.map((genre) => genre.id);
  if (!before) return { used: ids(used), unused: ids(unused) };

  const labels = new Map(genres.map((genre) => [genre.id, genre.label]));
  const kept = (group: string[]) => group.filter((id) => labels.has(id));
  const places = { used: kept(before.used), unused: kept(before.unused) };
  const known = new Set([...places.used, ...places.unused]);
  const join = (group: string[], added: T[]) => {
    for (const { id, label } of added) {
      if (known.has(id)) continue;
      const at = isTyping()
        ? -1
        : group.findIndex(
            (other) => compare(labels.get(other) ?? "", label) > 0,
          );
      group.splice(at < 0 ? group.length : at, 0, id);
    }
  };
  join(places.used, used);
  join(places.unused, unused);
  return places;
}
