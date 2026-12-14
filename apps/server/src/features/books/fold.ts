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
