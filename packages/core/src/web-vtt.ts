/** A line of a transcript; times in milliseconds. */
export type TranscriptLine = { start: number; end: number; text: string };

const timing =
  /^\s*(?:(\d+):)?([0-5]\d):([0-5]\d)\.(\d{3})\s*-->\s*(?:(\d+):)?([0-5]\d):([0-5]\d)\.(\d{3})(?:\s.*)?$/;

// whisper.cpp does not escape, so only what looks like a tag is one.
const tag = /<\/?(?:[a-z]|\d)[^<>]*>/gi;

const entities: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": "\u00a0",
  "&lrm;": "\u200e",
  "&rlm;": "\u200f",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&apos;": "'",
};

const escapes: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
};

/** The lines of a WebVTT file by start; `null` when it is none. */
export function readWebVtt(file: string): TranscriptLine[] | null {
  const content = file
    .replace(/^\ufeff/, "")
    .replace(/\r\n?/g, "\n")
    .replaceAll("\0", "\ufffd");
  if (!/^WEBVTT(?:[ \t\n]|$)/.test(content)) return null;
  return content
    .split(/\n{2,}/)
    .flatMap(readBlock)
    .sort((a, b) => a.start - b.start);
}

export function writeWebVtt(lines: TranscriptLine[]): string {
  const cues = lines.map(
    ({ start, end, text }) =>
      `${timestamp(start)} --> ${timestamp(end)}\n${text.replace(/[&<>]/g, (sign) => escapes[sign] as string)}\n`,
  );
  return ["WEBVTT\n", ...cues].join("\n");
}

// A timing starts a new cue even without an empty line before it.
function readBlock(block: string): TranscriptLine[] {
  const rows = block.split("\n");
  const starts = rows.flatMap((row, index) =>
    timing.test(row) ? [index] : [],
  );
  return starts.flatMap((start, i) =>
    readCue(rows.slice(start, starts[i + 1])),
  );
}

function readCue([first = "", ...rest]: string[]): TranscriptLine[] {
  const times = timing.exec(first);
  if (!times) return [];
  const text = rest
    .join(" ")
    .replace(tag, "")
    .replace(
      /&(?:amp|lt|gt|nbsp|lrm|rlm|quot|apos|#39|#x27);/g,
      (entity) => entities[entity] as string,
    )
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return [];
  const start = milliseconds(times.slice(1, 5));
  const end = Math.max(start, milliseconds(times.slice(5, 9)));
  return [{ start, end, text }];
}

function milliseconds([hours, minutes, seconds, rest]: (
  | string
  | undefined
)[]): number {
  return (
    ((Number(hours ?? 0) * 60 + Number(minutes)) * 60 + Number(seconds)) *
      1000 +
    Number(rest)
  );
}

function timestamp(time: number): string {
  const pad = (value: number, length = 2) =>
    String(value).padStart(length, "0");
  const seconds = Math.floor(time / 1000);
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}.${pad(time % 1000, 3)}`;
}
