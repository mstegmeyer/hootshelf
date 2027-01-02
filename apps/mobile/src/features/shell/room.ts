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

/** White laid this thick over a room, as one solid colour. */
const whiteOver = (room: string, share: number) =>
  `#${[1, 3, 5]
    .map((at) => {
      const channel = Number.parseInt(room.slice(at, at + 2), 16);
      return Math.round(channel + (255 - channel) * share)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;

const players = new Map<string, Colors>();

/**
 * The colours of the player, which is a room as a whole: its sheet also holds
 * a transcript, a field and buttons, so every ground and text has one. One
 * object for a room, for which `themed` styles are built once.
 */
export function playerColors(room: string): Colors {
  let colors = players.get(room);
  if (!colors) {
    colors = {
      ...roomColors(room),
      ground: room,
      raised: whiteOver(room, 0.12),
      inkNav: whiteOver(room, 0.84),
      inkMuted: whiteOver(room, 0.84),
      accentTint: whiteOver(room, 0.18),
      chip: whiteOver(room, 0.18),
      segmentTrack: whiteOver(room, 0.12),
      // A held main button, whose label is the room's colour.
      accentHover: whiteOver(room, 0.84),
      onAccent: room,
    };
    players.set(room, colors);
  }
  return colors;
}
