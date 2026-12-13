// SQLite ignores case only for A to Z and knows nothing of accents, so the
// Library searches and sorts by folded copies of the text, stored beside it.
// apps/mobile/src/data/fold.ts is a copy of `fold` and must stay the same.

import { eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import { book } from "../../db/schema.ts";

/** Bump whenever `fold` changes, so existing libraries refold on next start. */
export const foldVersion = "1";
const foldVersionKey = "fold_version";

// Letters that Unicode does not decompose into a base letter and a mark.
const baseLetters: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
};

/**
 * Text as search and sorting compare it: accents and umlauts become their
 * base letter and every letter lower case, so "Émile" folds to "emile" and
 * "Strauß" to "strauss" (but "Müller" to "muller", not "mueller").
 */
export function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[ßæœøłđ]/g, (letter) => baseLetters[letter] ?? letter);
}

type BookText = { title: string; authors: string[]; sortKey: string };

/**
 * A book's title, authors and sort key with their folded copies. Every write
 * of any of the three stores all of this, so the copies cannot fall behind.
 */
export function withFolded({ title, authors, sortKey }: BookText) {
  return {
    title,
    authors,
    sortKey,
    foldedTitle: fold(title),
    foldedSortKey: fold(sortKey),
    // One line each, so that a search cannot match across title and author.
    foldedSearchText: [title, ...authors].map(fold).join("\n"),
  };
}

/**
 * Stores the folded copies anew whenever the stored `fold_version` differs
 * from `version` (a library from before they existed, or after the folding
 * rule changed), then records `version`.
 */
export function refoldBooks(db: Db, version = foldVersion) {
  if (getMeta(db, foldVersionKey) === version) return;
  db.transaction((tx) => {
    const rows = tx
      .select({
        id: book.id,
        title: book.title,
        authors: book.authors,
        sortKey: book.sortKey,
        foldedTitle: book.foldedTitle,
        foldedSortKey: book.foldedSortKey,
        foldedSearchText: book.foldedSearchText,
      })
      .from(book)
      .all();
    for (const row of rows) {
      const { foldedTitle, foldedSortKey, foldedSearchText } = withFolded(row);
      if (
        foldedTitle !== row.foldedTitle ||
        foldedSortKey !== row.foldedSortKey ||
        foldedSearchText !== row.foldedSearchText
      ) {
        tx.update(book)
          .set({ foldedTitle, foldedSortKey, foldedSearchText })
          .where(eq(book.id, row.id))
          .run();
      }
    }
    setMeta(tx, foldVersionKey, version);
  });
}
