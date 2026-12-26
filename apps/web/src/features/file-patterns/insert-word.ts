import { type PatternWord, wordsOf } from "@hootshelf/core";

/** The letters before the cursor inside an open pair of braces that has no word yet; null elsewhere. */
export function typedWord(text: string, cursor: number) {
  const open = /\{([^{}]*)$/.exec(text.slice(0, cursor));
  if (!open) return null;
  const [, inside = ""] = open;
  const typed = /[\p{L}_]*$/u.exec(inside)?.[0] ?? "";
  const beside: string[] =
    inside.slice(0, inside.length - typed.length).match(/[\p{L}_]+/gu) ?? [];
  const words: readonly string[] = wordsOf("tracks");
  if (beside.some((run) => words.includes(run))) return null;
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
  const rest = text.slice(to).replace(/^[\p{L}_]+/u, "");
  if (!/^[^{}]*\}/.test(rest)) {
    return { text: `${before}}${rest}`, cursor: before.length + 1 };
  }
  const cursor = before.length + (rest.startsWith("}") ? 1 : 0);
  return { text: before + rest, cursor };
}

/** The pattern with the word suggested for a mistyped one, such as `{author}` for `part` `{autor}`. */
export function applySuggestion(
  pattern: string,
  part: string,
  suggestion: string,
) {
  const [typed, ...more] = part.match(/[\p{L}_]+/gu) ?? [];
  const repaired =
    typed && more.length === 0
      ? part.replace(typed, suggestion.slice(1, -1))
      : suggestion;
  return pattern.replace(part, () => repaired);
}
