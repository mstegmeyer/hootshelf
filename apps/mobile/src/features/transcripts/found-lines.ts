import {
  isPhraseHit,
  isWordsHit,
  lineQuery,
  searchWords,
} from "@hootshelf/core";

type Line = { start: number; text: string };

/** Folded once per transcript, not with every letter: it can have 20,000 lines. */
const folded = new WeakMap<Line[], string[][]>();

function wordsOf(lines: Line[]) {
  let words = folded.get(lines);
  if (!words) {
    words = lines.map((line) => searchWords(line.text));
    folded.set(lines, words);
  }
  return words;
}

/** As the server compares them: the last word may be unfinished. */
const wordTests = (words: string[]) =>
  words.map((word, i) =>
    i === words.length - 1
      ? (other: string) => other.startsWith(word)
      : (other: string) => other === word,
  );

/**
 * Where the lines with the whole phrase are, or, only without any, those with
 * all words in any order. Null while too little is typed.
 */
export function foundLines(lines: Line[], typed: string): number[] | null {
  const words = lineQuery(typed);
  if (!words) return null;
  const all = wordsOf(lines);
  const where = (isHit: (line: string[], next: string[]) => boolean) =>
    all.flatMap((line, i) => (isHit(line, all[i + 1] ?? []) ? [i] : []));
  const phrases = where((line, next) => isPhraseHit(words, line, next));
  if (phrases.length > 0) return phrases;
  const tests = wordTests(words);
  return where((line, next) => isWordsHit(tests, line, next));
}

/** A found line's text, with the next one when the hit goes on there, in parts that say what was asked for. */
export function passageOf(lines: Line[], index: number, typed: string) {
  const words = lineQuery(typed) ?? [];
  const tests = wordTests(words);
  const all = wordsOf(lines);
  const own = all[index] ?? [];
  const isAlone =
    isPhraseHit(words, own, []) ||
    (!isPhraseHit(words, own, all[index + 1] ?? []) &&
      isWordsHit(tests, own, []));
  const text = (isAlone ? [index] : [index, index + 1])
    .map((i) => lines[i]?.text ?? "")
    .join(" ");
  // Every second piece is a word; the ones between are what separates them.
  return text.split(/([\p{L}\p{M}\p{N}]+)/u).map((part, i) => ({
    text: part,
    marked:
      i % 2 === 1 &&
      searchWords(part).some((word) => tests.some((test) => test(word))),
  }));
}
