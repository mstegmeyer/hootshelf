/** The genres that books have and then those none has yet, each by name. */
export function genreGroups<T extends { label: string; bookCount: number }>(
  genres: T[],
  compare: (a: string, b: string) => number,
): { used: T[]; unused: T[] } {
  const sorted = genres.toSorted((a, b) => compare(a.label, b.label));
  return {
    used: sorted.filter((genre) => genre.bookCount > 0),
    unused: sorted.filter((genre) => genre.bookCount === 0),
  };
}
