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

// A picture that expo-image has kept shows at once instead of fading in again.
const fadeIn = { duration: 160, skipOnCacheHit: "all" } as const;

/**
 * How a cover's picture appears: a thumbnail stored on the phone at once, also
 * when it stands in for the full cover. With a transition Android would fade
 * the stand-in in, and let the place show through when the full cover comes.
 */
export const coverTransition = (storedThumbnail: string | null) =>
  storedThumbnail ? null : fadeIn;
