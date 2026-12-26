import {
  ALL_FORMATS,
  type AudioSample,
  AudioSampleSink,
  Input,
  type InputAudioTrack,
  UrlSource,
} from "mediabunny";
import { type Decoded, trackAudio } from "./decoded-audio.ts";
import type { TrackAudio } from "./hear-track.ts";

/** Decoding starts this early, for the decoder to settle. */
const prerollSeconds = 2;

/** Thrown when the browser cannot decode the file. */
export class UnreadableAudio extends Error {}

/** The server refuses in JSON; anything else is a proxy's page. */
const isFromProxy = ({ ok, status, headers }: Response) =>
  !ok && status !== 416 && !headers.get("content-type")?.includes("json");

/** Throws while the server is away, as Mediabunny tries again after a throw. */
const audioFetch =
  (onAway: () => void): typeof fetch =>
  async (input, init) => {
    try {
      const response = await fetch(input, init);
      if (isFromProxy(response)) {
        throw new Error(`The server is away: ${response.status}`);
      }
      return response;
    } catch (error) {
      if (!init?.signal?.aborted) onAway();
      throw error;
    }
  };

/**
 * Reads from the server in pieces; holds the last 60 seconds, never the track.
 * Calls `onAway` for every try that found no server.
 */
export async function openTrack(
  url: string,
  onAway: () => void,
): Promise<TrackAudio & { close(): void }> {
  const source = new UrlSource(url, { fetchFn: audioFetch(onAway) });
  const input = new Input({ formats: ALL_FORMATS, source });
  try {
    const track = await decodableTrack(input);
    return {
      ...trackAudio((from) => decode(track, from)),
      close: () => input.dispose(),
    };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

async function decodableTrack(input: Input): Promise<InputAudioTrack> {
  if (!(await input.canRead())) throw new UnreadableAudio();
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) throw new UnreadableAudio();
  return track;
}

async function* decode(
  track: InputAudioTrack,
  from: number,
): AsyncGenerator<Decoded> {
  const sink = new AudioSampleSink(track);
  const start = from > 0 ? from - prerollSeconds : undefined;
  for await (const sample of sink.samples(start)) {
    let decoded: Decoded;
    try {
      decoded = mono(sample);
    } finally {
      sample.close();
    }
    yield decoded;
  }
}

function mono(sample: AudioSample): Decoded {
  const { numberOfFrames, numberOfChannels, sampleRate, timestamp } = sample;
  const samples = new Float32Array(numberOfFrames);
  const plane = new Float32Array(numberOfFrames);
  for (let channel = 0; channel < numberOfChannels; channel++) {
    sample.copyTo(plane, { planeIndex: channel, format: "f32-planar" });
    for (let i = 0; i < numberOfFrames; i++) {
      samples[i] =
        (samples[i] as number) + (plane[i] as number) / numberOfChannels;
    }
  }
  return { timestamp, sampleRate, samples };
}
