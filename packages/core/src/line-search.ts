import { fold } from "./fold.ts";

/** How far before its line a hit starts to play. */
export const hitLeadMs = 2_000;

/** Letters it takes, in all words together, before lines are searched. */
export const minSearchLetters = 3;

/** Folded words without punctuation; index, query and check all split text with it. */
export function searchWords(text: string): string[] {
  return fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** The words to look for, or null while fewer than `minSearchLetters` are typed. */
export function lineQuery(typed: string): string[] | null {
  const words = searchWords(typed);
  return words.join("").length < minSearchLetters ? null : words;
}

/** The words follow each other from inside `line`, the last one may be unfinished. */
export function isPhraseHit(
  words: string[],
  line: string[],
  next: string[],
): boolean {
  const last = words.length - 1;
  const all = [...line, ...next];
  return line.some((_, from) =>
    words.every((word, i) =>
      i === last ? all[from + i]?.startsWith(word) : all[from + i] === word,
    ),
  );
}

/** Every test finds a word in `line`, or in `line` and `next` but not in `next` alone. */
export function isWordsHit(
  tests: ((word: string) => boolean)[],
  line: string[],
  next: string[],
): boolean {
  const findsAll = (words: string[]) => tests.every((test) => words.some(test));
  return findsAll(line) || (findsAll([...line, ...next]) && !findsAll(next));
}
