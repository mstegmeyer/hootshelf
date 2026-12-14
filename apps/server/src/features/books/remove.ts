import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { book, bookFile, copy, loan } from "../../db/schema.ts";
import { removeFile } from "./files.ts";
import { deleteBookIfUnreferenced } from "./service.ts";

/**
 * Removes every copy and file of several books, then deletes each book that
 * nobody has read or borrowed; the others stay in the reading histories.
 * A lent copy refuses the whole request before anything is removed.
 */
export async function removeBooks(db: Db, paths: Paths, bookIds: string[]) {
  const ids = [...new Set(bookIds)];
  const files = db.transaction((tx) => {
    const found = tx
      .select({ id: book.id })
      .from(book)
      .where(inArray(book.id, ids))
      .all();
    if (found.length !== ids.length) {
      throw new ApiError(404, "not_found", "Book not found");
    }
    const lent = tx
      .select({ bookId: loan.bookId, title: book.title })
      .from(loan)
      .innerJoin(book, eq(book.id, loan.bookId))
      .where(
        and(
          inArray(loan.bookId, ids),
          isNull(loan.endedOn),
          // A lent copy; a borrowed book has no copy of ours.
          isNotNull(loan.copyId),
        ),
      )
      .get();
    if (lent) {
      throw new ApiError(409, "copy_lent", `"${lent.title}" is lent out`, {
        bookId: lent.bookId,
      });
    }
    tx.delete(copy).where(inArray(copy.bookId, ids)).run();
    return tx
      .select({ id: bookFile.id, bookId: bookFile.bookId })
      .from(bookFile)
      .where(inArray(bookFile.bookId, ids))
      .all();
  });
  for (const file of files) {
    await removeFile(db, paths, file.bookId, file.id);
  }
  const kept: string[] = [];
  for (const id of ids) {
    if ((await deleteBookIfUnreferenced(db, paths, id)).kept) kept.push(id);
  }
  return { removed: ids.length - kept.length, kept };
}
