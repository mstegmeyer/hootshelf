import { searchWords, type TranscriptLine } from "@hootshelf/core";
import type { Word } from "./speech-model.ts";

const pause = 1_500;
const sentenceLength = 30;
const clauseLength = 50;
const longest = 90;

export const spaceBetween = (language: string) =>
  language === "ja" || language === "zh" ? "" : " ";

/**
 * The speech model's alignment times no punctuation on its own and would drop
 * it, so it goes with a neighbouring word.
 */
export function withUntimed<T extends { text: string; labels: number[] }>(
  words: T[],
  space: string,
): T[] {
  const joined: T[] = [];
  let opening = "";
  for (const word of words) {
    const last = joined.at(-1);
    if (word.labels.length) {
      joined.push({ ...word, text: opening + word.text });
      opening = "";
    } else if (!last || /^[\p{Ps}\p{Pi}]/u.test(word.text)) {
      opening += word.text + space;
    } else {
      last.text += space + word.text;
    }
  }
  return joined;
}

function isFull(text: string): boolean {
  // Closing quotes and brackets; German closes with what others open with.
  const bare = text.replace(/[\p{Pe}\p{Pf}\p{Pi}"']+$/u, "");
  return (
    (text.length >= sentenceLength && /[.!?…。！？]$/.test(bare)) ||
    (text.length >= clauseLength && /[,;:、，]$/.test(bare)) ||
    text.length >= longest
  );
}

/** Joins words to lines of about a sentence. */
export function linesOf(words: Word[], language: string): TranscriptLine[] {
  const space = spaceBetween(language);
  const lines: TranscriptLine[] = [];
  let text = "";
  let start = 0;
  for (const [i, word] of words.entries()) {
    if (!text) start = word.start;
    text = [text, word.text.trim()].filter(Boolean).join(space);
    const next = words[i + 1];
    if (next && next.start - word.end < pause && !isFull(text)) continue;
    if (searchWords(text).length) lines.push({ start, end: word.end, text });
    text = "";
  }
  return lines;
}
