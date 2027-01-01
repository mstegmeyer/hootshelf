/** One more than a picker shows, so that it still has two when one is deleted. */
const kept = 3;

/** The places chosen last, newest first, after one more choice. */
export function latestPlaces(
  ids: readonly string[],
  chosen: string | null,
): string[] {
  if (chosen === null) return [...ids];
  return [chosen, ...ids.filter((id) => id !== chosen)].slice(0, kept);
}
