/** Width over height above which a cover is not book-shaped. */
export const squareCoverRatio = 0.85;

/**
 * How a cover image fills a book-shaped (2:3) tile: ordinary portrait covers
 * fill it, cropping small differences; near-square ones, such as audiobook
 * artwork, are shown whole.
 */
export function coverFit(size: {
  width: number;
  height: number;
}): "cover" | "contain" {
  if (!(size.width > 0) || !(size.height > 0)) return "cover";
  return size.width / size.height > squareCoverRatio ? "contain" : "cover";
}
