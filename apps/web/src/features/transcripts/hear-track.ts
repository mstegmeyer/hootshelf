import type { TranscriptLine } from "@hootshelf/core";
import { type Chunk, isThin, linesOf, wordCount } from "./heard.ts";

export const samplesPerMs = 16;
export type Model = (samples: Float32Array) => Promise<Chunk[]>;
/** One track as 16 kHz mono; shorter than asked only at its end. May go back up to 30 s. */
export type TrackAudio = {
  read(from: number, length: number): Promise<Float32Array>;
};
/** Lines that will not change any more; `to` is `null` at the track's end. Times inside the track. */
export type TrackPiece = {
  from: number;
  to: number | null;
  lines: TranscriptLine[];
};

const windowLength = 30_000;
// At most half a window, so that half of the new one is new.
const maxLead = windowLength / 2;
const minLead = 5_000;
const pieceLength = 300_000;

export async function hearTrack({
  audio,
  model,
  from,
  onProgress,
  onPiece,
}: {
  audio: TrackAudio;
  model: Model;
  /** Where an earlier run ended, a `to` of one of its pieces. */
  from: number;
  onProgress: (position: number) => void;
  onPiece: (piece: TrackPiece) => void;
}): Promise<void> {
  const heardFrom = new Set<number>();
  const hear = async (start: number, asked: number) => {
    const samples = await audio.read(start, asked);
    if (!samples.length) return null;
    if (asked === windowLength) heardFrom.add(start);
    const last = samples.length < asked * samplesPerMs;
    const length = Math.round(samples.length / samplesPerMs);
    const heard = linesOf(await model(samples), { start, length, last });
    return { ...heard, start, last };
  };

  let position = from;
  let sent = from;
  let lines: TranscriptLine[] = [];
  let starts: number[] = [];
  for (;;) {
    let kept = await hear(position, windowLength);
    if (!kept) break;
    if (isThin(kept, position)) {
      const lineStarts = lines
        .map((line) => line.start)
        .filter(
          (at) =>
            at >= position - maxLead &&
            at <= position - minLead &&
            !heardFrom.has(at),
        );
      const back = lineStarts.length
        ? Math.max(...lineStarts)
        : position - minLead;
      // Sent lines must stay as they are, a line that is cut into comes twice,
      // and the same window gets the same answer. Then a shorter one stands in.
      const usable =
        back >= sent &&
        !heardFrom.has(back) &&
        !lines.some((line) => line.start < back && line.end > back);
      const again = usable
        ? await hear(back, windowLength)
        : await hear(position, windowLength / 2);
      if (again && again.end > position) {
        const before = lines.filter((line) => line.start >= again.start);
        if (
          wordCount(again.lines) >
          wordCount(before) + wordCount(kept.lines)
        ) {
          kept = again;
        }
      }
    }
    const { start, end, last } = kept;
    lines = [...lines.filter((line) => line.start < start), ...kept.lines];
    starts = [...starts.filter((at) => at < start), start];
    position = end;
    onProgress(position);

    // A window's length back, so that going back never touches sent lines.
    const safe = starts.findLast((at) => at <= position - windowLength);
    if (safe !== undefined && safe - sent >= pieceLength) {
      onPiece({
        from: sent,
        to: safe,
        lines: lines.filter((line) => line.start < safe),
      });
      lines = lines.filter((line) => line.start >= safe);
      sent = safe;
    }
    if (last) break;
  }
  onPiece({ from: sent, to: null, lines });
}
