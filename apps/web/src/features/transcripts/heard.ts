import { searchWords, type TranscriptLine } from "@hootshelf/core";

/** What the speech model answers; seconds inside the window, `null` where it did not finish. */
export type Chunk = { timestamp: [number | null, number | null]; text: string };

export type Heard = {
  lines: TranscriptLine[];
  /** Where to go on. */
  end: number;
};

const minAdvance = 1_000;
const repeatsKept = 3;
const longLine = 10_000;
const minWordsPerSecond = 1;
const longGap = 8_000;

const isFinished = ({ timestamp }: Chunk) => !timestamp.includes(null);

/** The window's lines; `start` and `length` in ms, `last` when the track ends in it. */
export function linesOf(
  chunks: Chunk[],
  window: { start: number; length: number; last: boolean },
): Heard {
  const { start, length, last } = window;
  const at = (seconds: number) =>
    start + Math.round(Math.min(Math.max(seconds * 1000, 0), length));
  const lineOf = ({ timestamp: [from, to], text }: Chunk) => ({
    start: from === null ? start : at(from),
    end: to === null ? start + length : at(to),
    text: text.trim(),
  });

  const finished = chunks.filter(isFinished);
  const [opening] = chunks;
  if (!last && !finished.length && opening) {
    const from = lineOf(opening).start;
    // The next window hears the whole sentence instead of one cut off here.
    if (from - start >= minAdvance) return { lines: [], end: from };
  }
  const counted = last || !finished.length ? chunks : finished;
  const lines = counted
    .map(lineOf)
    .filter((line) => wordCount([line]) > 0 && line.end >= line.start);
  const end =
    last || !finished.length
      ? start + length
      : Math.max(
          start + minAdvance,
          ...finished.map((chunk) => lineOf(chunk).end),
        );
  return { lines: withoutRepeats(lines), end };
}

/** A model that loses its way says one line, or two in turn, over and over. */
function withoutRepeats(lines: TranscriptLine[]): TranscriptLine[] {
  const keys = lines.map((line) => searchWords(line.text).join(" "));
  const timesInARow = (from: number, period: number) => {
    const repeats = (offset: number) =>
      from + offset + period <= keys.length &&
      keys
        .slice(from, from + period)
        .every((key, i) => keys[from + offset + i] === key);
    let times = 1;
    while (repeats(times * period)) times++;
    return times;
  };

  const kept: TranscriptLine[] = [];
  let from = 0;
  while (from < lines.length) {
    const period = [1, 2].find((p) => timesInARow(from, p) > repeatsKept);
    kept.push(...lines.slice(from, from + (period ?? 1)));
    from += period ? period * timesInARow(from, period) : 1;
  }
  return kept;
}

export const wordCount = (lines: TranscriptLine[]): number =>
  lines.reduce((sum, line) => sum + searchWords(line.text).length, 0);

/** Whether hardly anything was heard for so long that speech may be missing. */
export function isThin(heard: Heard, start: number): boolean {
  let covered = start;
  for (const line of heard.lines) {
    const duration = line.end - line.start;
    const sparse = wordCount([line]) < (duration / 1000) * minWordsPerSecond;
    if (line.start - covered > longGap || (duration > longLine && sparse)) {
      return true;
    }
    covered = Math.max(covered, line.end);
  }
  return heard.end - covered > longGap;
}
