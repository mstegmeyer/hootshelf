import { readWebVtt, type TranscriptLine, writeWebVtt } from "./web-vtt.ts";

export type TranscriptFile = { name: string; text: string };
/** `name` is the audio file's name with its ending; `duration` 0 when unknown. */
export type TranscriptTrack = { name: string; duration: number };
/** What a file covers; `track` is null for one file over a whole book of several tracks. */
export type TranscriptPart = {
  file: string;
  track: string | null;
  lines: number;
};
export type TranscriptRefusal =
  | { reason: "unknownLength"; track: string }
  | { reason: "wrongNumber"; files: number; tracks: number }
  | { reason: "notWebVtt"; file: string }
  | { reason: "noLines"; file: string }
  | { reason: "afterEnd"; file: string; start: number; end: number };
export type Transcript = { parts: TranscriptPart[]; lines: TranscriptLine[] };

// Speech models invent a last line, and an audio file's length can be slightly off.
const lateLineMs = 5_000;

// The language is fixed because browser and server must sort alike.
const byName = new Intl.Collator("en", { numeric: true });

/** The first track whose length is unknown: every time after it would be wrong. */
export function trackOfUnknownLength(tracks: TranscriptTrack[]): string | null {
  return tracks.find((track) => !track.duration)?.name ?? null;
}

export function readTranscript(
  files: TranscriptFile[],
  tracks: TranscriptTrack[],
): Transcript | { refused: TranscriptRefusal } {
  const unknown = trackOfUnknownLength(tracks);
  if (unknown !== null) {
    return { refused: { reason: "unknownLength", track: unknown } };
  }
  if (files.length !== 1 && files.length !== tracks.length) {
    return {
      refused: {
        reason: "wrongNumber",
        files: files.length,
        tracks: tracks.length,
      },
    };
  }

  const read: { file: string; lines: TranscriptLine[] }[] = [];
  for (const { name, text } of inTrackOrder(files, tracks)) {
    const lines = readWebVtt(text);
    if (!lines) return { refused: { reason: "notWebVtt", file: name } };
    read.push({ file: name, lines });
  }
  const first = read[0];
  if (first && read.every(({ lines }) => !lines.length)) {
    return { refused: { reason: "noLines", file: first.file } };
  }

  const covered =
    files.length === tracks.length
      ? tracks.map(({ name, duration }) => ({ track: name, duration }))
      : [
          {
            track: null,
            duration: tracks.reduce((sum, track) => sum + track.duration, 0),
          },
        ];
  const transcript: Transcript = { parts: [], lines: [] };
  let offset = 0;
  for (const [index, { file, lines }] of read.entries()) {
    const { track, duration } = covered[index] as (typeof covered)[number];
    for (const { start, end, text } of lines) {
      if (start > duration + lateLineMs) {
        return {
          refused: { reason: "afterEnd", file, start, end: duration },
        };
      }
      transcript.lines.push({
        start: offset + Math.min(start, duration),
        end: offset + Math.min(end, duration),
        text,
      });
    }
    transcript.parts.push({ file, track, lines: lines.length });
    offset += duration;
  }
  return transcript;
}

/**
 * One WebVTT text per track, with times from the track's beginning. The lines
 * come by start; each goes to the track it starts in.
 */
export function writeTranscript(
  lines: TranscriptLine[],
  tracks: { duration: number }[],
): string[] {
  const own: TranscriptLine[][] = tracks.map(() => []);
  let index = 0;
  let offset = 0;
  for (const { start, end, text } of lines) {
    let duration = tracks[index]?.duration ?? 0;
    while (index < tracks.length - 1 && start >= offset + duration) {
      offset += duration;
      duration = tracks[++index]?.duration ?? 0;
    }
    own[index]?.push({
      start: start - offset,
      end: Math.min(end - offset, duration),
      text,
    });
  }
  return own.map(writeWebVtt);
}

function inTrackOrder(
  files: TranscriptFile[],
  tracks: TranscriptTrack[],
): TranscriptFile[] {
  const key = (name: string) => name.normalize("NFC").toLowerCase();
  const stemmed = files.map((file) => ({
    file,
    stem: key(file.name).replace(/\.vtt$/, ""),
  }));
  const matched = tracks.flatMap((track) => {
    const name = key(track.name);
    const fitting = [name, name.replace(/\.[^.]*$/, "")];
    const found = stemmed.filter(({ stem }) => fitting.includes(stem));
    return found.length === 1 ? found : [];
  });
  const ordered =
    new Set(matched).size === tracks.length
      ? matched
      : [...stemmed].sort((a, b) => byName.compare(a.stem, b.stem));
  return ordered.map(({ file }) => file);
}
