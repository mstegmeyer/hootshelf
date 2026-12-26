/** Where the followed line stands, as a share of the text's height. */
export const spokenLinePlace = 0.35;

const nearEndMs = 120_000;
/** How often to ask, near the end of an unfinished transcript, whether there is more. */
export const askForMoreMs = 30_000;

/** Whether `time` comes close to where an unfinished transcript ends; one without `until` is complete. */
export const isNearTranscriptEnd = (until: number | null, time: number) =>
  until !== null && time > until - nearEndMs;

/**
 * The index of the line being spoken: the last one that has started, also in
 * the pause after it. -1 before the first.
 */
export function spokenLineAt(lines: { start: number }[], time: number) {
  let from = 0;
  let to = lines.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if ((lines[middle]?.start ?? 0) <= time) from = middle + 1;
    else to = middle;
  }
  return from - 1;
}

/** Lines that follow each other in one chapter. */
export type ChapterLines<L> = {
  /** Null in a book without chapters. */
  chapter: number | null;
  /** The index of the first of them among all lines. */
  first: number;
  lines: L[];
};

/**
 * The lines, with a new part where a chapter starts. Lines are timed by ear
 * and may start a moment before their chapter, so the middle of one decides.
 */
export function linesByChapter<L extends { start: number; end: number }>(
  lines: L[],
  chapters: { start: number }[],
) {
  const parts: ChapterLines<L>[] = [];
  let next = 0;
  for (const [index, line] of lines.entries()) {
    const middle = (line.start + line.end) / 2;
    while ((chapters[next]?.start ?? Number.POSITIVE_INFINITY) <= middle) {
      next++;
    }
    const chapter = chapters.length > 0 ? Math.max(next - 1, 0) : null;
    const part = parts.at(-1);
    if (part?.chapter === chapter) part.lines.push(line);
    else parts.push({ chapter, first: index, lines: [line] });
  }
  return parts;
}
