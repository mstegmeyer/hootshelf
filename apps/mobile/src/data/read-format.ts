// Which formats to offer after a book is finished.

import { ownedFormats, type ReadFormat } from "@hootshelf/core";
import { getBook } from "./library.ts";
import { getMyReading } from "./reading.ts";
import type { LocalDb } from "./schema.ts";
import { syncState } from "./sync.ts";

/**
 * The forms to choose from when the current read is finished without a format;
 * empty when there is nothing to ask.
 */
export function formatsToAsk(
  db: LocalDb,
  userId: string,
  bookId: string,
): ReadFormat[] {
  if (!syncState(db).readFormat) return [];
  const mine = getMyReading(db, userId, bookId);
  const found = getBook(db, bookId);
  const current = mine?.current;
  if (!found || current?.status !== "read" || current.format !== null)
    return [];
  const owned = ownedFormats({
    copies: found.copies,
    files: found.files,
    borrowed: mine?.borrowedFrom != null,
  });
  return owned.length > 1 ? owned : [];
}
