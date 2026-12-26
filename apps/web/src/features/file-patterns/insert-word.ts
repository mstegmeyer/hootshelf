import {
  knownWords,
  type PatternWord,
  restOfWord,
  unfinishedWord,
} from "@hootshelf/core";

/** The letters before the cursor inside an open pair of braces that has no word yet; null elsewhere. */
export function typedWord(text: string, cursor: number) {
  const inside = /\{([^{}]*)$/.exec(text.slice(0, cursor))?.[1];
  if (inside === undefined) return null;
  const typed = unfinishedWord.exec(inside)?.[0] ?? "";
  const beside = inside.slice(0, inside.length - typed.length);
  if (knownWords(beside).length > 0) return null;
  return { start: cursor - typed.length, typed };
}

/** Completes the word being typed and closes its brace, else puts `{word}` in place of the selection. */
export function insertWord(
  text: string,
  [from, to]: [number, number],
  word: PatternWord,
) {
  const open = typedWord(text, from);
  if (!open) {
    const before = `${text.slice(0, from)}{${word}}`;
    return { text: before + text.slice(to), cursor: before.length };
  }
  const before = text.slice(0, open.start) + word;
  const rest = text.slice(to).replace(restOfWord, "");
  if (!/^[^{}]*\}/.test(rest)) {
    return { text: `${before}}${rest}`, cursor: before.length + 1 };
  }
  const cursor = before.length + (rest.startsWith("}") ? 1 : 0);
  return { text: before + rest, cursor };
}

/** The pattern with the mistyped run of letters replaced by the suggested word. */
export function applySuggestion(
  pattern: string,
  {
    part,
    typed,
    typedAt,
    suggestion,
  }: { part: string; typed: string; typedAt: number; suggestion: string },
) {
  const after = part.slice(typedAt + typed.length);
  const repaired = part.slice(0, typedAt) + suggestion.slice(1, -1) + after;
  return pattern.replace(part, () => repaired);
}
