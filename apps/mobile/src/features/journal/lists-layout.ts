import { largeTextScale } from "../shell/layout.ts";

const coverWidth = 92;
/** From this text size on, a larger cover would only push the texts away. */
const largestCover = 1.6;

/**
 * How wide a cell of a row of covers is, and the cover in it. The cell grows
 * with the text, or dates and words would be cut, but not beyond the `room`.
 */
export function coverCell(fontScale: number, room: number) {
  const width = Math.min(room, Math.round(coverWidth * Math.max(1, fontScale)));
  return {
    width,
    cover: Math.min(width, Math.round(coverWidth * largestCover)),
  };
}

/** At the ordinary text size: a cover, or three lines. */
const wantedHeight = 76;
const placeLine = 18;

/**
 * How high every row of the books to read is. With large text the place no
 * longer fits beside the authors and gets up to two lines below them.
 */
export function wantedRow(fontScale: number) {
  const placeBelow = fontScale > largeTextScale;
  const height = wantedHeight + (placeBelow ? 2 * placeLine : 0);
  return { placeBelow, height: Math.ceil(height * Math.max(1, fontScale)) };
}
