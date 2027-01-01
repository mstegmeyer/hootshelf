import { ordinaryTextScale } from "../shell/layout.ts";

/** The large player's cover: never wider, never narrower. */
const widest = 222;
const narrowest = 88;
/** Beside the title, where the transcript or a note has its place. */
const besideTitle = 52;
/** From here on the transcript has room beside the controls. An unfolded iPhone Duo's sheet is 652 wide. */
const besideMinWidth = 640;
/** What everything but the cover and its room takes, and what of that grows with the text. */
const controls = 300;
const text = 90;
/** The title's second line, for the narrower column beside a transcript. */
const secondLine = 50;

/**
 * How the large player is laid out in a sheet of this size: how wide its cover
 * is, whether the transcript stands beside the controls, and whether the cover
 * stands `inPlace` beside the title: for the transcript, or for a note, whose
 * field the keyboard would otherwise cover.
 */
export function playerLayout({
  height,
  width,
  fontScale,
  transcript,
  note,
}: {
  height: number;
  width: number;
  fontScale: number;
  transcript: boolean;
  /** A note is being typed. */
  note: boolean;
}) {
  const beside = width >= besideMinWidth;
  const inPlace = note || (transcript && !beside);
  if (inPlace) return { cover: besideTitle, beside, inPlace };
  const words = beside ? text + secondLine : text;
  const free = height - controls - words * fontScale;
  return {
    cover: Math.round(Math.max(narrowest, Math.min(widest, free * 0.6))),
    beside,
    inPlace,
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
