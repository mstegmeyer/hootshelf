import { coverTones, toneOf } from "@hootshelf/core";
import { type Colors, lightColors } from "../../theme.ts";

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

/** The colours of what lies on a room: white text, whatever the appearance. */
export const roomColors = (room: string): Colors => ({
  ...lightColors,
  ink: lightColors.white,
  inkMuted: "rgba(255, 255, 255, 0.84)",
  accent: lightColors.white,
  control: "rgba(255, 255, 255, 0.5)",
  border: "rgba(255, 255, 255, 0.3)",
  surface: room,
  onInk: room,
});
