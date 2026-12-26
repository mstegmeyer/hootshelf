import { fold } from "./fold.ts";
import { searchWords } from "./line-search.ts";

/** Query words shorter than this are left out of the comparison. */
const minWordLength = 3;

/** How far a query word of this length may be from a text word. */
const allowedDistance = (length: number) =>
  length >= 8 ? 2 : length >= 4 ? 1 : 0;

/**
 * Damerau–Levenshtein distance (optimal string alignment) between `a` and
 * `b`: insertions, deletions, substitutions and swaps of neighbouring letters
 * each count one. Anything beyond `max` is returned as `max + 1`.
 */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const x = [...a];
  const y = [...b];
  let before = new Array<number>(y.length + 1).fill(0);
  let previous = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      let value = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) {
        value = Math.min(value, (before[j - 2] ?? 0) + 1);
      }
      current[j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
    before = previous;
    previous = current;
  }
  return Math.min(previous[y.length] ?? 0, max + 1);
}

const lettersOf = (word: string) => {
  let mask = 0;
  for (let i = 0; i < word.length; i++) mask |= 1 << (word.charCodeAt(i) & 31);
  return mask;
};

const hasMoreBitsThan = (mask: number, count: number) => {
  let rest = mask;
  for (let i = 0; i < count; i++) rest &= rest - 1;
  return rest !== 0;
};

/** The words as close to `word` as "Did you mean" allows, without `word` itself. */
export function closeWordsIn(word: string, words: readonly string[]): string[] {
  const max = allowedDistance(word.length);
  if (max === 0) return [];
  const letters = lettersOf(word);
  return words.filter((other) => {
    if (other === word || Math.abs(other.length - word.length) > max) {
      return false;
    }
    // Every edit brings or takes at most one letter, and `editDistance` is too
    // slow to run on all the words of a library's transcripts.
    const others = lettersOf(other);
    return (
      !hasMoreBitsThan(letters & ~others, max) &&
      !hasMoreBitsThan(others & ~letters, max) &&
      editDistance(word, other, max) <= max
    );
  });
}

/**
 * The least distance from a query word to one of the text's words, or null
 * when none is close enough. The query's last word may also start a text
 * word, since it may still be being typed.
 */
function wordDistance(word: string, textWords: string[], last: boolean) {
  const max = allowedDistance(word.length);
  let best: number | null = null;
  for (const textWord of textWords) {
    if (last && textWord.startsWith(word)) return 0;
    const distance = editDistance(word, textWord, max);
    if (distance <= max && (best === null || distance < best)) {
      best = distance;
      if (best === 0) break;
    }
  }
  return best;
}

/**
 * The ids of the entries whose text comes close to `query`, for suggesting
 * what a search with a typo meant. Both sides are folded and split into
 * words; every query word of three or more letters must be near some word
 * of the text (exactly for three letters, one edit for four to seven, two
 * for eight or more), in any order. The best `limit` come first, by total
 * distance, then by text.
 */
export function closeMatches(
  query: string,
  entries: { id: string; text: string }[],
  limit: number,
): string[] {
  const all = searchWords(query);
  const words = all
    .map((word, i) => ({ word, last: i === all.length - 1 }))
    .filter(({ word }) => word.length >= minWordLength);
  if (words.length === 0 || limit <= 0) return [];

  const matches: { id: string; text: string; distance: number }[] = [];
  for (const entry of entries) {
    const text = fold(entry.text);
    const textWords = searchWords(text);
    let distance = 0;
    for (const { word, last } of words) {
      const near = wordDistance(word, textWords, last);
      if (near === null) {
        distance = -1;
        break;
      }
      distance += near;
    }
    if (distance >= 0) matches.push({ id: entry.id, text, distance });
  }
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return matches
    .sort(
      (a, b) =>
        a.distance - b.distance ||
        compare(a.text, b.text) ||
        compare(a.id, b.id),
    )
    .slice(0, limit)
    .map((match) => match.id);
}
