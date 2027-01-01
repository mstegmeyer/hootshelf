import { coverTones, toneOf } from "@hootshelf/core";
import { lightColors } from "../../theme.ts";

/**
 * The colour of the room around a book, which has white text on it whatever
 * the appearance: a deep tone of its cover, or pine as long as none is known.
 * Only the server's address of a cover has its tone: a stored `file://` picture
 * gives pine.
 */
export function roomOf(coverAddress: string | null | undefined): string {
  const tone = toneOf(coverAddress ?? null);
  return tone ? coverTones(tone).deep : lightColors.pine;
}
