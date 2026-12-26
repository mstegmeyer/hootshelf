import { describe, expect, it } from "vitest";
import { type Decoded, trackAudio } from "./decoded-audio.ts";

const rate = 16_000;

/** A piece of a steady signal, so that silence and overlaps show. */
const piece = (timestamp: number, seconds: number): Decoded => ({
  timestamp,
  sampleRate: rate,
  samples: new Float32Array(Math.round(seconds * rate)).fill(1),
});

function decoderOf(pieces: Decoded[]) {
  const starts: number[] = [];
  return {
    starts,
    async *decode(from: number) {
      starts.push(from);
      yield* pieces;
    },
  };
}

const read = (pieces: Decoded[], from = 0, length = 60_000) =>
  trackAudio(decoderOf(pieces).decode).read(from, length);

/** The loudness in the middle of each half second. */
const halfSeconds = (samples: Float32Array) =>
  Array.from({ length: Math.round(samples.length / (rate / 2)) }, (_, i) =>
    Math.round(samples[i * (rate / 2) + rate / 4] as number),
  );

/** Ten minutes of one-second pieces that rise, so that a place shows. */
const long: Decoded[] = Array.from({ length: 600 }, (_, second) => ({
  timestamp: second,
  sampleRate: rate,
  samples: new Float32Array(rate).fill(second / 600),
}));

describe("trackAudio", () => {
  it("leaves silence where the times leave a gap", async () => {
    const samples = await read([piece(0, 1), piece(2, 1)]);
    expect(halfSeconds(samples)).toEqual([1, 1, 0, 0, 1, 1]);
  });

  it("cuts what overlaps", async () => {
    const samples = await read([piece(0, 1), piece(0.5, 1)]);
    expect(samples).toHaveLength(1.5 * rate);
  });

  it("does not follow a step of less than 20 ms", async () => {
    const samples = await read([piece(0, 1), piece(1.01, 1)]);
    expect(samples).toHaveLength(2 * rate);
  });

  it("starts in the middle of a track", async () => {
    const decoder = decoderOf(long.slice(298));
    const samples = await trackAudio(decoder.decode).read(300_000, 1_000);
    expect(decoder.starts).toEqual([300]);
    expect(samples).toHaveLength(rate);
    expect(samples[rate / 2]).toBeCloseTo(300 / 600);
  });

  it("is shorter at the track's end and empty after it", async () => {
    const audio = trackAudio(decoderOf([piece(0, 1)]).decode);
    expect(await audio.read(0, 30_000)).toHaveLength(rate);
    expect(await audio.read(1_000, 30_000)).toHaveLength(0);
  });

  it("goes back into what it holds without decoding again", async () => {
    const decoder = decoderOf(long);
    const audio = trackAudio(decoder.decode);
    for (const from of [0, 30_000, 60_000]) await audio.read(from, 30_000);
    for (const from of [45_000, 30_000]) {
      expect(await audio.read(from, 30_000)).toEqual(
        await read(long, from, 30_000),
      );
    }
    expect(decoder.starts).toEqual([0]);
  });

  it("decodes anew after decoding failed", async () => {
    let attempts = 0;
    const audio = trackAudio(async function* () {
      attempts++;
      yield piece(0, 1);
      if (attempts < 3) throw new Error("gone");
      yield piece(1, 1);
    });
    await expect(audio.read(0, 30_000)).rejects.toThrow("gone");
    await expect(audio.read(0, 30_000)).rejects.toThrow("gone");
    expect(await audio.read(0, 30_000)).toHaveLength(2 * rate);
  });

  it("decodes again for what it no longer holds", async () => {
    const decoder = decoderOf(long);
    const audio = trackAudio(decoder.decode);
    const start = await audio.read(0, 30_000);
    for (let from = 30_000; from <= 120_000; from += 30_000) {
      await audio.read(from, 30_000);
    }
    expect(await audio.read(0, 30_000)).toEqual(start);
    expect(decoder.starts).toEqual([0, 0]);
  });
});
