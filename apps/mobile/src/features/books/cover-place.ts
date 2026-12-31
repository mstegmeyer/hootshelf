import { coverColorIndex, coverTones, toneOf } from "@hootshelf/core";
import { coverCloths, lightColors } from "../../theme.ts";

export function coverColor(seed: string) {
  return coverCloths[coverColorIndex(seed, coverCloths.length)];
}

/** The colours of a cover's place without its picture, and of text on it. */
export function coverPlace(id: string, thumbnailUrl: string | null) {
  const tone = toneOf(thumbnailUrl);
  if (!tone)
    return { backgroundColor: coverColor(id), color: lightColors.white };
  const { spine, ink } = coverTones(tone);
  return { backgroundColor: spine, color: ink };
}
