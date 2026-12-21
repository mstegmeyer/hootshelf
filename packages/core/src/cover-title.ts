/** The smallest share of its size a generated cover's title shrinks to. */
export const minCoverTitleScale = 0.6;

/**
 * How much a generated cover's title shrinks so its widest word fits a line.
 * Unmeasured or empty (no widest word) keeps full size; the floor keeps a
 * very long word legible, where the title then ends in an ellipsis.
 */
export function coverTitleScale(
  widest: number | undefined,
  available: number,
): number {
  if (!widest || !(available > 0) || widest <= available) return 1;
  return Math.max(
    minCoverTitleScale,
    Math.floor((available / widest) * 100) / 100,
  );
}
