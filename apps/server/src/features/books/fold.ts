// SQLite ignores case only for A to Z and knows nothing of accents, so the
// Library searches and sorts by folded copies of the text, stored beside it.

import { fold } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import { book } from "../../db/schema.ts";

/** Bump whenever `fold` changes, so existing libraries refold on next start. */
export const foldVersion = "1";
const foldVersionKey = "fold_version";

type BookText = {
  title: string;
  authors: string[];
  narrators: string[];
  sortAs: string;
};

/**
 * A book's title, authors, narrators and sort key with their folded copies.
 * Every write of any of the four stores all of this, so the copies cannot fall
 * behind.
 */
export function withFolded({ title, authors, narrators, sortAs }: BookText) {
  return {
    title,
    authors,
    narrators,
    sortAs,
    foldedTitle: fold(title),
    foldedSortKey: fold(sortAs),
    // One line each, so that a search cannot match across title and names.
    foldedSearchText: [title, ...authors, ...narrators].map(fold).join("\n"),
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
        narrators: book.narrators,
        sortAs: book.sortAs,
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
