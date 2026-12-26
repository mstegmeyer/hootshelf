import type { TranscriptLine } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import {
  hearTrack,
  samplesPerMs,
  type TrackAudio,
  type TrackPiece,
} from "./hear-track.ts";
import type { Chunk } from "./heard.ts";

const minutes = (count: number) => count * 60_000;

/** A sentence of 4 s every 4.3 s. */
const sentencesFor = (duration: number): TranscriptLine[] =>
  Array.from({ length: Math.floor((duration + 300) / 4_300) }, (_, i) => ({
    start: i * 4_300,
    end: i * 4_300 + 4_000,
    text: `Satz ${i}.`,
  }));

/** Every sample carries its own time, so a model can tell which window it hears. */
const audioOf = (duration: number): TrackAudio => ({
  async read(from, length) {
    const count = Math.max(0, Math.min(length, duration - from)) * samplesPerMs;
    const samples = new Float32Array(count);
    for (let i = 0; i < count; i++) samples[i] = from + i / samplesPerMs;
    return samples;
  },
});

type Window = { start: number; length: number };
/** Answers instead of the sentences in the window, unless `undefined`. */
type Mishearing = (window: Window) => Chunk[] | undefined;

const chunksOf = (
  sentences: TranscriptLine[],
  { start, length }: Window,
): Chunk[] =>
  sentences
    .filter((line) => line.end > start && line.start < start + length)
    .map((line) => ({
      timestamp: [
        Math.max(0, line.start - start) / 1000,
        line.end > start + length ? null : (line.end - start) / 1000,
      ],
      text: ` ${line.text}`,
    }));

async function run(
  duration: number,
  {
    sentences = sentencesFor(duration),
    from = 0,
    mishear = () => undefined,
  }: {
    sentences?: TranscriptLine[];
    from?: number;
    mishear?: Mishearing;
  } = {},
) {
  const windows: Window[] = [];
  const pieces: TrackPiece[] = [];
  const positions: number[] = [];
  /** How far behind the heard position each piece ended. */
  const distances: number[] = [];
  await hearTrack({
    audio: audioOf(duration),
    from,
    async model(samples) {
      const window = {
        start: samples[0] as number,
        length: samples.length / samplesPerMs,
      };
      windows.push(window);
      return mishear(window) ?? chunksOf(sentences, window);
    },
    onProgress: (position) => positions.push(position),
    onPiece(piece) {
      if (piece.to !== null) {
        distances.push((positions.at(-1) as number) - piece.to);
      }
      pieces.push(piece);
    },
  });
  const lines = pieces.flatMap((piece) => piece.lines);
  return { windows, pieces, lines, positions, distances };
}

/** A line with a word a second, so that it is not thin. */
const talk = (start: number, end: number, name: string): TranscriptLine => ({
  start,
  end,
  text: Array.from(
    { length: (end - start) / 1000 },
    (_, i) => `${name}${i}`,
  ).join(" "),
});

const sentencesAfter = (from: number, duration: number) =>
  sentencesFor(duration - from).map((line) => ({
    ...line,
    start: line.start + from,
    end: line.end + from,
  }));

const oneWord: Chunk[] = [{ timestamp: [0, 30], text: "Hm." }];

describe("hearTrack", () => {
  it("hears a track once, without a gap or a doubled line", async () => {
    const { lines } = await run(minutes(20));
    expect(lines).toEqual(sentencesFor(minutes(20)));
  });

  it("goes on where a piece ended", async () => {
    const full = await run(minutes(20));
    for (const { to } of full.pieces) {
      if (to === null) continue;
      const again = await run(minutes(20), { from: to });
      expect(again.lines).toEqual(full.lines.filter((l) => l.start >= to));
    }
  });

  it("gives a piece about every five minutes", async () => {
    const { pieces } = await run(minutes(20));
    expect(pieces).toHaveLength(4);
    expect(pieces.map((piece) => piece.from)).toEqual([
      0,
      ...pieces.slice(0, -1).map((piece) => piece.to),
    ]);
    expect(pieces.at(-1)?.to).toBeNull();
  });

  it("says how far it is", async () => {
    const { positions } = await run(minutes(2));
    expect(positions.at(-1)).toBe(minutes(2));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("ends a piece at least 30 s behind what was heard", async () => {
    const { distances } = await run(minutes(20));
    expect(distances).toHaveLength(3);
    expect(Math.min(...distances)).toBeGreaterThanOrEqual(30_000);
  });

  it("does not go back into a line", async () => {
    const sentences = [
      talk(0, 13_000, "a"),
      talk(13_000, 29_000, "b"),
      ...sentencesAfter(29_000, 60_000),
    ];
    const { lines, windows } = await run(60_000, {
      sentences,
      mishear: ({ start, length }) =>
        start === 29_000 && length === 30_000 ? oneWord : undefined,
    });
    expect(windows[2]).toEqual({ start: 29_000, length: 15_000 });
    expect(lines).toEqual(sentences);
  });

  it("does not hear the same window again", async () => {
    const sentences = [talk(0, 10_000, "a"), ...sentencesAfter(10_000, 60_000)];
    const { lines, windows } = await run(60_000, {
      sentences,
      mishear: ({ start, length }) => {
        if (length !== 30_000) return;
        if (start === 10_000) return oneWord;
        if (start === 0) {
          return [
            { timestamp: [0, 10], text: sentences[0]?.text as string },
            { timestamp: [10, null], text: "b" },
          ];
        }
      },
    });
    expect(windows[2]).toEqual({ start: 10_000, length: 15_000 });
    expect(lines).toEqual(sentences);
  });

  it("does not go back before where it started", async () => {
    const { lines, windows } = await run(minutes(2), {
      from: 43_000,
      mishear: ({ start, length }) =>
        start === 43_000 && length === 30_000 ? oneWord : undefined,
    });
    expect(Math.min(...windows.map((w) => w.start))).toBe(43_000);
    expect(lines).toEqual(
      sentencesFor(minutes(2)).filter((line) => line.start >= 43_000),
    );
  });

  // The thin window is at 29.8 s; from 21.5 s, four words are already known.
  it.each([
    ["adds too few words", 9, "v w x y z"],
    ["does not reach further", 8, "t u v w x y z"],
  ])("refuses a second answer that %s", async (_, to, text) => {
    const { lines, windows } = await run(minutes(2), {
      mishear: ({ start }) => {
        if (start === 29_800) return oneWord;
        if (start === 21_500) return [{ timestamp: [0, to], text }];
      },
    });
    expect(windows[2]).toEqual({ start: 21_500, length: 30_000 });
    expect(lines.map((line) => line.text)).toContain("Hm.");
    expect(lines.map((line) => line.text)).not.toContain(text);
  });

  it("starts a little earlier when speech is missing", async () => {
    const place = (await run(minutes(5))).windows[3]?.start as number;
    const { lines, windows } = await run(minutes(5), {
      mishear: ({ start }) => (start === place ? oneWord : undefined),
    });
    expect(windows.some((w) => w.start === place)).toBe(true);
    expect(lines).toEqual(sentencesFor(minutes(5)));
  });

  it("hears the first 15 seconds alone at a track's start", async () => {
    const { lines, windows } = await run(minutes(2), {
      mishear: ({ start, length }) =>
        start === 0 && length === 30_000 ? oneWord : undefined,
    });
    expect(windows[1]).toEqual({ start: 0, length: 15_000 });
    expect(lines).toEqual(sentencesFor(minutes(2)));
  });

  it("tries a silent window twice at most", async () => {
    const { pieces, windows } = await run(minutes(10), { sentences: [] });
    expect(windows.length).toBeLessThanOrEqual((2 * minutes(10)) / 30_000);
    expect(windows[3]).toEqual({ start: 25_000, length: 30_000 });
    expect(pieces.at(-1)?.to).toBeNull();
    expect(pieces.flatMap((piece) => piece.lines)).toEqual([]);
  });

  it("keeps the first answer when the second is no better", async () => {
    const { lines } = await run(30_000, {
      mishear: ({ length }) => [
        {
          timestamp: [0, length / 1000],
          text: length === 30_000 ? "Ado Eva" : "Abel Kain",
        },
      ],
    });
    expect(lines).toEqual([{ start: 0, end: 30_000, text: "Ado Eva" }]);
  });

  it("ends with a track of 300 ms and with one of exactly 60 s", async () => {
    const short = [{ start: 0, end: 300, text: "Ja." }];
    expect((await run(300, { sentences: short })).pieces).toEqual([
      { from: 0, to: null, lines: short },
    ]);
    expect((await run(60_000)).lines).toEqual(sentencesFor(60_000));
  });
});
