import {
  closeWordsIn,
  isPhraseHit,
  isWordsHit,
  searchWords,
} from "@hootshelf/core";
import type Database from "better-sqlite3";

// Runs in the search's own thread, so it imports nothing else of the server.

export const maxHits = 100;
const maxCandidates = 5000;
/** Comparing a word with all others takes milliseconds, and searches wait in line. */
const maxSimilarSearchWords = 20;

export type LineSearch = {
  words: string[];
  transcripts: number[] | null;
  limit: number;
};

/** `rank` 0: the phrase, 1: all words, 2: similar words. */
export type FoundLine = {
  id: number;
  rank: 0 | 1 | 2;
  start: number;
  text: string;
};

/** One token per transcript, which the index stores with every line. */
export const fileToken = (transcriptId: number) => `t${transcriptId}`;

// Words are letters and digits only, so quoting them is enough.
const quoted = (word: string) => `"${word}"`;

/**
 * The query's words as the index is asked for them. A last word of one or two
 * letters is left out and only checked: as a prefix it matches too much of the
 * index to be quick.
 */
function indexed(words: string[]) {
  const unfinished = (words.at(-1)?.length ?? 0) > 2;
  const asked = unfinished ? words : words.slice(0, -1);
  return {
    asked,
    star: (i: number) => (unfinished && i === asked.length - 1 ? "*" : ""),
  };
}

function phraseMatch(words: string[]) {
  const { asked, star } = indexed(words);
  return `(${quoted(asked.join(" "))}${star(asked.length - 1)})`;
}

function wordsMatch(words: string[], close: string[][]) {
  const { asked, star } = indexed(words);
  const each = asked.map((word, i) => {
    const any = [quoted(word) + star(i), ...(close[i] ?? []).map(quoted)];
    return any.length > 1 ? `(${any.join(" OR ")})` : any.join();
  });
  return `(${each.join(" AND ")})`;
}

const wordTests = (words: string[], close: string[][]) =>
  words.map((word, i) => {
    const near = new Set(close[i]);
    const last = i === words.length - 1;
    return (other: string) =>
      (last ? other.startsWith(word) : other === word) || near.has(other);
  });

export function createLineSearch(sqlite: Database.Database) {
  const candidates = sqlite
    .prepare<[string], number>(
      "select rowid from transcript_index where transcript_index match ? order by rowid",
    )
    .pluck();
  const lineAt = sqlite.prepare<
    [number],
    { start: number; text: string; next: string | null }
  >(
    `select line.start, line.text, next.text as next from transcript_line line
    left join transcript_line next on next.id = line.id + 1 where line.id = ?`,
  );
  const newWords = sqlite.prepare<[number], { rowid: number; word: string }>(
    "select rowid, word from transcript_word where rowid > ? order by rowid",
  );

  // Kept for the next search: asking the index for its words is much slower.
  const vocabulary: string[] = [];
  let lastWord = 0;
  function closeWords(words: string[]) {
    for (const { rowid, word } of newWords.iterate(lastWord)) {
      vocabulary.push(word);
      lastWord = rowid;
    }
    return words.map((word) => closeWordsIn(word, vocabulary));
  }

  return ({ words, transcripts, limit }: LineSearch): FoundLine[] => {
    const scope = transcripts
      ? `file : (${transcripts.map((id) => quoted(fileToken(id))).join(" OR ")}) AND `
      : "";
    const found = new Map<number, FoundLine>();

    function round(
      rank: FoundLine["rank"],
      match: string,
      isHit: (line: string[], next: string[]) => boolean,
    ) {
      let read = 0;
      for (const id of candidates.iterate(`${scope}text : ${match}`)) {
        if (found.size >= maxHits || ++read > maxCandidates) return;
        const line = found.has(id) ? undefined : lineAt.get(id);
        if (!line) continue;
        const own = searchWords(line.text);
        const next = searchWords(line.next ?? "");
        if (!isHit(own, next)) continue;
        const text = isHit(own, []) ? line.text : `${line.text} ${line.next}`;
        found.set(id, { id, rank, start: line.start, text });
      }
    }

    round(0, phraseMatch(words), (line, next) =>
      isPhraseHit(words, line, next),
    );
    const wordsRound = (rank: 1 | 2, close: string[][]) => {
      const tests = wordTests(words, close);
      round(rank, wordsMatch(words, close), (line, next) =>
        isWordsHit(tests, line, next),
      );
    };
    if (found.size < limit && words.length > 1) wordsRound(1, []);
    if (found.size < limit && words.length <= maxSimilarSearchWords) {
      const close = closeWords(words);
      // Without a close word this would ask what was asked before.
      if (close.some((near) => near.length > 0)) wordsRound(2, close);
    }
    return [...found.values()];
  };
}
