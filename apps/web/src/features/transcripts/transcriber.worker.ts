import { timeOf, trackAt } from "@hootshelf/core";
import { hearTrack } from "./hear-track.ts";
import { NoModel } from "./model-files.ts";
import { loadSpeechModel } from "./speech-model.ts";
import { type SpeechModel, speechModel } from "./speech-models.ts";
import { openTrack, UnreadableAudio } from "./track-audio.ts";
import type { FromWorker, ToWorker } from "./worker-messages.ts";

const engines: Record<SpeechModel["engine"], typeof loadSpeechModel> = {
  transcribe2: loadSpeechModel,
};

const send = (message: FromWorker) => self.postMessage(message);

// One message starts it; whoever wants it to stop terminates the worker.
self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    await new Promise((resolve, reject) => {
      transcribe(data, reject).then(resolve, reject);
    });
    send({ type: "finished" });
  } catch (error) {
    const reason =
      error instanceof NoModel
        ? "noModel"
        : error instanceof UnreadableAudio
          ? "unreadable"
          : "broken";
    send({ type: "failed", reason, message: String(error) });
  }
};

async function transcribe(
  { model: name, language, from, tracks }: ToWorker,
  onLost: (reason: Error) => void,
) {
  const model = speechModel(name);
  if (!model) throw new NoModel(`${name} is not offered any more`);
  let told = 0;
  const hear = await engines[model.engine]({
    model,
    language,
    onLost,
    onProgress: (loaded, total) => {
      // The download comes in tens of thousands of parts.
      if (loaded < total && loaded - told < total / 200) return;
      told = loaded;
      send({ type: "loading", loaded, total });
    },
  });
  const book = {
    duration: tracks.reduce((sum, track) => sum + track.duration, 0),
    tracks: tracks.map((track, position) => ({ ...track, position })),
    chapters: [],
  };
  const first = trackAt(book, from);
  for (const track of book.tracks.slice(first.index)) {
    // What is heard past the track's duration would be the next track's time.
    const inBook = (time: number) =>
      timeOf(book, track.position, Math.min(time, track.duration));
    const audio = await openTrack(track.url, () => send({ type: "away" }));
    try {
      await hearTrack({
        audio,
        hear,
        language,
        longestStretch: model.longestStretch,
        from: track.position === first.index ? first.offset : 0,
        onProgress: (position) =>
          send({ type: "progress", position: inBook(position) }),
        onPiece: ({ from, to, lines }) => {
          const piece = {
            from: inBook(from),
            to: inBook(to ?? track.duration),
            lines: lines.map(({ start, end, text }) => ({
              start: inBook(start),
              end: inBook(end),
              text,
            })),
          };
          // Nothing is left of what lies wholly past the track's duration.
          if (piece.to > piece.from) send({ type: "piece", piece });
        },
      });
    } finally {
      audio.close();
    }
  }
}
