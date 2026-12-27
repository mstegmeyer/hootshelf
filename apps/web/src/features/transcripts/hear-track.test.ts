import type { TranscriptLine } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import {
  hearTrack,
  samplesPerMs,
  type TrackAudio,
  type TrackPiece,
} from "./hear-track.ts";

const minutes = (count: number) => count * 60_000;

/** A pause of 300 ms every 4.3 s, so that pauses fall at odd places. */
const isQuiet = (time: number) => time % 4_300 >= 4_000;

async function run(duration: number, from = 0, wordLength = 600) {
  /** Where each stretch of sound begins, known to the model by its buffer. */
  const starts = new WeakMap<ArrayBufferLike, number>();
  const audio: TrackAudio = {
    async read(start, length) {
      const count =
        Math.max(0, Math.min(length, duration - start)) * samplesPerMs;
      const samples = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        samples[i] = isQuiet(start + i / samplesPerMs) ? 0 : 0.5;
      }
      starts.set(samples.buffer, start);
      return samples;
    },
  };
  const stretches: { start: number; end: number }[] = [];
  const pieces: TrackPiece[] = [];
  const positions: number[] = [];
  await hearTrack({
    audio,
    language: "de",
    longestStretch: 35_000,
    from,
    // A word a second, running past the stretch like a word that is cut into.
    async hear(samples) {
      const start = starts.get(samples.buffer) as number;
      const length = samples.length / samplesPerMs;
      stretches.push({ start, end: start + length });
      const words = [];
      const first = Math.ceil(start / 1000) * 1000;
      for (let at = first; at < start + length; at += 1000) {
        words.push({
          start: at - start,
          end: at - start + wordLength,
          text: `w${at / 1000}`,
        });
      }
      return words;
    },
    onProgress: (position) => positions.push(position),
    onPiece: (piece) => pieces.push(piece),
  });
  const lines = pieces.flatMap((piece) => piece.lines);
  return { stretches, pieces, lines, positions };
}

const spoken = (lines: TranscriptLine[]) =>
  lines.flatMap((line) => line.text.split(" "));
const words = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => `w${from + i}`);

describe("hearTrack", () => {
  it("says every word once at its time", async () => {
    const { lines } = await run(minutes(20));
    expect(spoken(lines)).toEqual(words(0, 1200));
    for (const line of lines) {
      expect(`w${line.start / 1000}`).toBe(line.text.split(" ")[0]);
    }
  });

  it("cuts where it is quiet", async () => {
    const { stretches, positions } = await run(minutes(20));
    for (const [i, { start, end }] of stretches.slice(0, -1).entries()) {
      expect(isQuiet(end)).toBe(true);
      expect(end - start).toBeGreaterThan(30_000);
      expect(end - start).toBeLessThan(35_000);
      expect(stretches[i + 1]?.start).toBe(end);
    }
    expect(positions).toEqual(stretches.map((stretch) => stretch.end));
    expect(positions.at(-1)).toBe(minutes(20));
  });

  it("holds lines inside their stretch", async () => {
    const { stretches, lines } = await run(minutes(5));
    for (const line of lines) {
      const stretch = stretches.find(
        ({ start, end }) => line.start >= start && line.start < end,
      );
      expect(line.end).toBeLessThanOrEqual(stretch?.end as number);
    }
  });

  it("ends no line before it starts", async () => {
    const { lines } = await run(minutes(1), 0, -5_000);
    for (const line of lines) {
      expect(line.end).toBeGreaterThanOrEqual(line.start);
    }
  });

  it("goes on where a piece ended as if it had never stopped", async () => {
    const full = await run(minutes(20));
    expect(full.pieces).toHaveLength(4);
    for (const { to } of full.pieces) {
      if (to === null) continue;
      const again = await run(minutes(20), to);
      const before = full.lines.filter((line) => line.start < to);
      expect([...before, ...again.lines]).toEqual(full.lines);
    }
  });

  it("gives a piece at the first cut after five minutes", async () => {
    const { pieces, stretches } = await run(minutes(20));
    for (const [i, piece] of pieces.slice(0, -1).entries()) {
      expect(piece.from).toBe(i ? pieces[i - 1]?.to : 0);
      const cut = stretches.find((s) => s.end - piece.from >= 300_000)?.end;
      expect(piece.to).toBe(cut);
    }
  });

  it.each([
    ["of no samples", 0, 0],
    ["of exactly 35 s", 35_000, 0],
    ["heard from its very end", 35_000, 35_000],
  ])("ends with a piece up to the end, also %s", async (_, duration, from) => {
    const { pieces, lines } = await run(duration, from);
    expect(pieces).toEqual([{ from, to: null, lines }]);
    expect(spoken(lines)).toEqual(words(from / 1000, duration / 1000));
  });

  it("passes on what reading throws", async () => {
    const broken = new Error("gone");
    await expect(
      hearTrack({
        audio: { read: () => Promise.reject(broken) },
        hear: async () => [],
        language: "de",
        longestStretch: 35_000,
        from: 0,
        onProgress: () => {},
        onPiece: () => {},
      }),
    ).rejects.toBe(broken);
  });
});
