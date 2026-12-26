import { editDistance } from "./close-match.ts";
import { safeName, unknownAuthor } from "./safe-name.ts";

export const patternKinds = ["ebook", "audiobook", "tracks"] as const;
/** `tracks` is an audiobook in several files, `audiobook` one in a single file. */
export type PatternKind = (typeof patternKinds)[number];
export type FilePatterns = Record<PatternKind, string>;
export const maxPatternLength = 200;

function layout(id: "title" | "series" | "flat", single: string) {
  const tracks = `${single}/{track}{ - track_title}`;
  return { id, patterns: { ebook: single, audiobook: single, tracks } };
}

const titleLayout = layout("title", "{author_sort}/{title}");

export const patternLayouts: readonly ReturnType<typeof layout>[] = [
  titleLayout,
  layout("series", "{author_sort}/{series}/{number - }{title}"),
  layout("flat", "{author_sort} - {title}"),
];

export const defaultPatterns: FilePatterns = titleLayout.patterns;

export function layoutOfPatterns(patterns: FilePatterns) {
  const match = patternLayouts.find((candidate) =>
    patternKinds.every((kind) => candidate.patterns[kind] === patterns[kind]),
  );
  return match?.id ?? null;
}

const bookWords = [
  "author",
  "author_sort",
  "title",
  "series",
  "number",
  "year",
  "language",
] as const;
const trackWords = [...bookWords, "track", "track_title"] as const;
export type PatternWord = (typeof trackWords)[number];

export function wordsOf(kind: PatternKind): readonly PatternWord[] {
  return kind === "tracks" ? trackWords : bookWords;
}

// A pair of braces, or else a brace without its partner.
const braces = /\{([^{}]*)\}|[{}]/g;
// An underscore belongs to a run only between letters. A run is a word only as
// a whole, so that a mistyped one is reported instead of half read.
const textRun = /\p{L}+(?:_+\p{L}+)*/gu;
/** A run at the end of a text, also while its next underscore waits for letters. */
export const unfinishedWord = /(?:\p{L}+_+)*\p{L}*$/u;
/** What is left of a run from a place inside it. */
export const restOfWord = /^(?:_*\p{L}+)*/u;

export function knownWords(text: string) {
  const words: readonly string[] = trackWords;
  const runs: string[] = text.match(textRun) ?? [];
  return runs.filter((run) => words.includes(run));
}

/** Where the words of `words` stand in a text. All else in it is text. */
const wordsAmong = (text: string, words: readonly string[]) =>
  [...text.matchAll(textRun)].filter(([run]) => words.includes(run));

const usedWords = (pattern: string) =>
  [...pattern.matchAll(braces)].flatMap(([, inside = ""]) =>
    knownWords(inside),
  );

export function usesSeries(pattern: string) {
  return usedWords(pattern).some((w) => w === "series" || w === "number");
}

export type PatternProblem =
  | { code: "empty" | "tooLong" | "brace" | "noTitle" | "noFolder" | "noTrack" }
  | { code: "trackBeforeFolder"; part: "{track}" | "{track_title}" }
  | { code: "severalWords" | "slashInBraces"; part: string }
  | {
      code: "unknownWord";
      part: string;
      /** The run of letters that the suggestion is for. */
      typed: string | null;
      /** Where that run starts in `part`. */
      typedAt: number | null;
      suggestion: string | null;
    };

/** The known word closest to any of the typed ones. */
function suggestionFor(part: string, words: readonly PatternWord[]) {
  let typed: string | null = null;
  let typedAt: number | null = null;
  let best: PatternWord | null = null;
  let bestDistance = Infinity;
  for (const { 0: run, index } of part.matchAll(textRun)) {
    const max = run.length <= 4 ? 1 : 2;
    for (const candidate of words) {
      const distance = editDistance(run.toLowerCase(), candidate, max);
      if (distance <= max && distance < bestDistance) {
        typed = run;
        typedAt = index;
        best = candidate;
        bestDistance = distance;
      }
    }
  }
  return { typed, typedAt, suggestion: best && `{${best}}` };
}

function checkBraces(
  part: string,
  words: readonly PatternWord[],
): PatternProblem | null {
  if (part.includes("/")) return { code: "slashInBraces", part };
  const [known, ...more] = wordsAmong(part, words);
  if (more.length > 0) return { code: "severalWords", part };
  if (known) return null;
  const suggestion = suggestionFor(part, words);
  return { code: "unknownWord", part, ...suggestion };
}

function checkTracks(pattern: string): PatternProblem | null {
  const parts = pattern.split("/").filter((part) => part.trim() !== "");
  const folderEnd = parts.findIndex((part) =>
    usedWords(part).includes("title"),
  );
  if (folderEnd === parts.length - 1) return { code: "noFolder" };
  if (!usedWords(pattern).includes("track")) return { code: "noTrack" };
  const early = usedWords(parts.slice(0, folderEnd + 1).join("/")).find(
    (w) => w === "track" || w === "track_title",
  );
  if (!early) return null;
  return { code: "trackBeforeFolder", part: `{${early}}` };
}

export function checkPattern(
  kind: PatternKind,
  pattern: string,
): PatternProblem | null {
  if (pattern.trim() === "") return { code: "empty" };
  if (pattern.length > maxPatternLength) return { code: "tooLong" };
  for (const [token, inside] of pattern.matchAll(braces)) {
    if (inside === undefined) return { code: "brace" };
    const problem = checkBraces(token, wordsOf(kind));
    if (problem) return problem;
  }
  if (!usedWords(pattern).includes("title")) return { code: "noTitle" };
  return kind === "tracks" ? checkTracks(pattern) : null;
}

export type BookNames = {
  author: string;
  authorSort: string;
  title: string;
  series: string | null;
  number: number | null;
  year: number | null;
  language: string | null;
};

type Values = Partial<Record<PatternWord, string>>;

function valuesOf(book: BookNames): Values {
  const [whole = "", fraction] = String(book.number ?? "").split(".");
  const number = [whole.padStart(2, "0"), fraction]
    .filter((digits) => digits !== undefined)
    .join(".");
  return {
    author: book.author.trim() || unknownAuthor,
    author_sort: book.authorSort.trim() || unknownAuthor,
    title: book.title,
    series: book.series ?? "",
    number: book.series && book.number !== null ? number : "",
    year: String(book.year ?? ""),
    language: book.language ?? "",
  };
}

/** A part of a checked pattern as a name, or null when nothing is left of it. */
function fill(part: string, values: Values) {
  // One pass over the pattern, so that braces in a value stay as they are.
  const text = part.replace(braces, (token, inside: string | undefined) => {
    if (inside === undefined) return token;
    const [found] = wordsAmong(inside, Object.keys(values));
    const value = found && values[found[0] as PatternWord];
    if (!value) return "";
    const after = inside.slice(found.index + found[0].length);
    return inside.slice(0, found.index) + value + after;
  });
  return text.trim() === "" ? null : safeName(text);
}

const fillParts = (parts: string[], values: Values) =>
  parts.map((part) => fill(part, values)).filter((name) => name !== null);

/** The names from the root down, the last one the file's, without ending. For a checked pattern. */
export function fileParts(pattern: string, book: BookNames): string[] {
  return fillParts(pattern.split("/"), valuesOf(book));
}

function trackValues(title: string, index: number, count: number): Values {
  const track = String(index + 1).padStart(
    Math.max(2, String(count).length),
    "0",
  );
  const repeated = new RegExp(`^${track}(?:[\\s_\\p{Pd}]+|$)`, "u");
  return { track, track_title: title.replace(repeated, "") };
}

/** The audiobook's folder, and each track's names below it. For a checked `tracks` pattern. */
export function trackParts(
  pattern: string,
  book: BookNames,
  tracks: readonly { title: string }[],
): { folder: string[]; files: string[][] } {
  const parts = pattern.split("/");
  const below =
    parts.findIndex((part) => usedWords(part).includes("title")) + 1;
  const values = valuesOf(book);
  return {
    folder: fillParts(parts.slice(0, below), values),
    files: tracks.map(({ title }, index) =>
      fillParts(parts.slice(below), {
        ...values,
        ...trackValues(title, index, tracks.length),
      }),
    ),
  };
}
