import { coverColorIndex, coverTones, toneOf } from "@hootshelf/core";
import { withoutTone } from "../../data/thumbnail-name.ts";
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
 * How a cover's picture appears: it fades in only over the place's colour. A
 * thumbnail stored on the phone shows at once, and so does whatever follows a
 * stand-in. Android never fades: expo-image goes on fading out the view into
 * which a picture that arrives during the fade is put, which stays unseen.
 */
export const coverTransition = (
  storedThumbnail: string | null,
  standIn: object | null | undefined,
) =>
  storedThumbnail || standIn || process.env.EXPO_OS === "android"
    ? null
    : fadeIn;

/** The same for a cover's thumbnail and its full picture, which share a shape. */
export const coverKey = (coverAddress: string) =>
  withoutTone(coverAddress).replace("?size=thumb&", "?");

type Fit = "cover" | "contain";
const fits = new Map<string, Fit>();

/** Lets the next view of a cover start with its fit instead of changing to it. */
export function rememberFit(key: string, fit: Fit) {
  fits.set(key, fit);
}

export const forgetFits = () => fits.clear();

export const knownFit = (key: string): Fit => fits.get(key) ?? "cover";
