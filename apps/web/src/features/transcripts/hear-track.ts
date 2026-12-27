import type { TranscriptLine } from "@hootshelf/core";
import { linesOf } from "./lines-of-words.ts";
import type { Hear } from "./speech-model.ts";

export const samplesPerMs = 16;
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

const cutWithin = 5_000;
const quietLength = 100;
const pieceLength = 300_000;

export async function hearTrack({
  audio,
  hear,
  language,
  longestStretch,
  from,
  onProgress,
  onPiece,
}: {
  audio: TrackAudio;
  hear: Hear;
  language: string;
  /** The most sound that `hear` takes, in ms. */
  longestStretch: number;
  /** Where an earlier run ended, a `to` of one of its pieces. */
  from: number;
  onProgress(position: number): void;
  onPiece(piece: TrackPiece): void;
}): Promise<void> {
  let position = from;
  let sent = from;
  let lines: TranscriptLine[] = [];
  for (;;) {
    const samples = await audio.read(position, longestStretch);
    if (!samples.length) break;
    const last = samples.length < longestStretch * samplesPerMs;
    const cut = last ? samples.length : quietestPlace(samples);
    const start = position;
    const end = start + Math.round(cut / samplesPerMs);
    const words = await hear(samples.subarray(0, cut));
    // Lines of their own for each stretch, so that any cut is a place to go on.
    for (const line of linesOf(words, language)) {
      const lineStart = Math.min(start + line.start, end);
      lines.push({
        start: lineStart,
        end: Math.min(Math.max(start + line.end, lineStart), end),
        text: line.text,
      });
    }
    position = end;
    onProgress(position);
    if (last) break;
    if (position - sent >= pieceLength) {
      onPiece({ from: sent, to: position, lines });
      lines = [];
      sent = position;
    }
  }
  onPiece({ from: sent, to: null, lines });
}

/** The middle of the quietest tenth of a second near the end: a pause, where no word is cut. */
function quietestPlace(samples: Float32Array): number {
  const size = quietLength * samplesPerMs;
  let quietest = Number.POSITIVE_INFINITY;
  let place = samples.length;
  for (
    let from = samples.length - cutWithin * samplesPerMs;
    from + size <= samples.length;
    from += size
  ) {
    let energy = 0;
    for (const sample of samples.subarray(from, from + size)) {
      energy += sample * sample;
    }
    if (energy < quietest) {
      quietest = energy;
      place = from + size / 2;
    }
  }
  return place;
}
