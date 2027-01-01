import { ordinaryTextScale, twoPaneMinWidth } from "../shell/layout.ts";

/** The large player's cover: never wider, never narrower. */
const widest = 222;
const narrowest = 88;
/** Beside the title, where the transcript has its place. */
const besideTitle = 52;
/** What everything but the cover and its room takes, and what of that grows with the text. */
const controls = 300;
const text = 90;

/**
 * How the large player is laid out in a sheet of this size: how wide its cover
 * is, and whether the transcript stands beside the controls.
 */
export function playerLayout({
  height,
  width,
  fontScale,
  transcript,
}: {
  height: number;
  width: number;
  fontScale: number;
  transcript: boolean;
}) {
  const beside = width >= twoPaneMinWidth;
  if (transcript && !beside) return { cover: besideTitle, beside };
  const free = height - controls - text * fontScale;
  return {
    cover: Math.round(Math.max(narrowest, Math.min(widest, free * 0.6))),
    beside,
  };
}

/** Whether the tools no longer fit in one row. */
export const toolsInTwoRows = (fontScale: number) =>
  fontScale > ordinaryTextScale;

/** Where on the edge a chapter but the first begins, as shares of the book. */
export const chapterTicks = (
  chapters: readonly { start: number }[],
  duration: number,
) =>
  duration > 0 ? chapters.slice(1).map(({ start }) => start / duration) : [];
