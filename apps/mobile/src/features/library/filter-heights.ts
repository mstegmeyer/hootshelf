/** The heights at which the filter sheet rests, as shares of its full one. */
export const filterHeights = [0.7, 1];

/**
 * How much of its full height the sheet shows, by what its stack tells of it:
 * the height it rests at, or last rested at while it moves. A moving sheet is
 * to fill any height, and one that leaves (-1) is to stay as it is.
 */
export function shownShare({
  index,
  stable,
}: {
  index: number;
  stable: boolean;
}): number {
  return (stable && filterHeights[index]) || 1;
}
