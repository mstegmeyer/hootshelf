import { actionTimes } from "@hootshelf/core";
import type { Snack } from "./snackbar.tsx";

const readingMsPerCharacter = 60;
const longestReadingMs = 15_000;
/** To read why something failed, and then to decide on the button beside it. */
const withActionMs = 10_000;

/**
 * How long a message stays: as long as its undo is on offer, otherwise until
 * it can be read and its button pressed.
 */
export function snackMs({ message, action, undoMs = 0, tone }: Snack) {
  if (undoMs > 0 && tone !== "error") return undoMs;
  return Math.max(
    undoMs,
    action ? withActionMs : actionTimes.undo,
    Math.min(readingMsPerCharacter * message.length, longestReadingMs),
  );
}
