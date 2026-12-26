import { samplesPerMs, type TrackAudio } from "./hear-track.ts";
import { Resampler } from "./resampler.ts";

/** A decoded piece of a file, its channels averaged; `timestamp` in seconds. */
export type Decoded = {
  timestamp: number;
  sampleRate: number;
  samples: Float32Array;
};

const held = 60_000 * samplesPerMs;
const ignoredStepSeconds = 0.02;

/**
 * `decode` starts at or a little before `from`, in seconds. The pieces' own
 * times decide where they go: counting alone would drift past gaps and padding.
 */
export function trackAudio(
  decode: (from: number) => AsyncIterable<Decoded>,
): TrackAudio {
  async function* resampled(first: number) {
    let resampler: Resampler | undefined;
    let rate = 0;
    let pushed = false;
    for await (const piece of decode(first / (samplesPerMs * 1000))) {
      if (!resampler) {
        rate = piece.sampleRate;
        resampler = new Resampler(rate, first);
      } else if (piece.sampleRate !== rate) {
        throw new Error(
          `The sample rate changes from ${rate} to ${piece.sampleRate}`,
        );
      }
      let at = Math.round(piece.timestamp * rate);
      if (pushed && Math.abs(at - resampler.end) <= rate * ignoredStepSeconds) {
        at = resampler.end;
      }
      if (at > resampler.end) {
        yield resampler.push(new Float32Array(at - resampler.end));
      }
      const rest = piece.samples.subarray(Math.max(0, resampler.end - at));
      if (rest.length) {
        pushed = true;
        yield resampler.push(rest);
      }
    }
    if (resampler) yield resampler.push(new Float32Array(0), true);
  }

  type Chunk = { start: number; samples: Float32Array };
  let source: AsyncGenerator<Float32Array> | undefined;
  let chunks: Chunk[] = [];
  let next = 0;

  return {
    async read(from, length) {
      const first = from * samplesPerMs;
      const end = first + length * samplesPerMs;
      if (!source || first < (chunks[0]?.start ?? next)) {
        await source?.return(undefined);
        source = resampled(first);
        chunks = [];
        next = first;
      }
      try {
        while (next < end) {
          const { value, done } = await source.next();
          if (done) break;
          chunks.push({ start: next, samples: value });
          next += value.length;
        }
      } catch (error) {
        // A failed generator only says "done", which would pass for the track's end.
        source = undefined;
        chunks = [];
        throw error;
      }

      const out = new Float32Array(Math.max(0, Math.min(end, next) - first));
      for (const { start, samples } of chunks) {
        const part = samples.subarray(
          Math.max(0, first - start),
          Math.max(0, first + out.length - start),
        );
        if (part.length) out.set(part, Math.max(0, start - first));
      }
      chunks = chunks.filter((c) => c.start + c.samples.length > end - held);
      return out;
    },
  };
}
