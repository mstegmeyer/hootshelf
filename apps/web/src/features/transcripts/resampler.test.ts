import { describe, expect, it } from "vitest";
import { Resampler } from "./resampler.ts";

const signal = (seconds: number, at: (time: number) => number) =>
  Float32Array.from({ length: seconds * 44_100 }, (_, i) => at(i / 44_100));

const noise = signal(11, (time) => Math.sin(time * time * 1_000));

const resample = (input: Float32Array) =>
  new Resampler(44_100).push(input, true);

const largestDifference = (a: Float32Array, b: Float32Array) =>
  a.reduce(
    (largest, value, i) =>
      Math.max(largest, Math.abs(value - (b[i] as number))),
    0,
  );

describe("Resampler", () => {
  it("keeps a tone's pitch and time", () => {
    const out = resample(
      signal(2, (time) =>
        time >= 1 && time < 1.5 ? Math.sin(2 * Math.PI * 440 * (time - 1)) : 0,
      ),
    );
    const loud = (value: number) => Math.abs(value) > 0.05;
    expect(out).toHaveLength(32_000);
    expect(Math.abs(out.findIndex(loud) - 16_000)).toBeLessThanOrEqual(16);
    expect(Math.abs(out.findLastIndex(loud) - 24_000)).toBeLessThanOrEqual(16);

    const burst = out.subarray(16_000, 24_000);
    const crossings = burst.filter(
      (value, i) => i > 0 && value < 0 !== (burst[i - 1] as number) < 0,
    ).length;
    expect(Math.abs(crossings - 440)).toBeLessThanOrEqual(2);
  });

  it("gives the same samples when it starts in the middle", () => {
    const whole = resample(noise).subarray(160_000);
    const resampler = new Resampler(44_100, 160_000);
    const middle = resampler.push(noise.subarray(resampler.end), true);

    expect(middle).toHaveLength(whole.length);
    expect(
      largestDifference(middle.subarray(100), whole.subarray(100)),
    ).toBeLessThanOrEqual(1e-6);
  });

  it("does not care how the input is cut", () => {
    const resampler = new Resampler(44_100);
    const pieces: number[] = [];
    for (let at = 0; at < noise.length; at += 1_024) {
      const last = at + 1_024 >= noise.length;
      pieces.push(...resampler.push(noise.subarray(at, at + 1_024), last));
    }
    expect(Float32Array.from(pieces)).toEqual(resample(noise));
  });
});
