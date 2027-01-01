import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { book, bookFile, copy, loan } from "../../db/schema.ts";
import { removeFile } from "../files/service.ts";
import { deleteBookIfUnreferenced } from "./service.ts";

/**
 * Removes every copy and file of several books, then deletes each book that
 * nobody has read or borrowed; the others stay in the reading histories.
 * A file that cannot be removed leaves its book and the file's row in place;
 * the other books are still removed and the first error is thrown at the end.
 * A lent copy refuses the whole request before anything is removed. An id
 * that no longer exists counts as removed. With `only`, whatever else the
 * books have stays, and so does its book; that includes a file stored in
 * place of a listed one, which has its id but another `createdAt`.
 */
export async function removeBooks(
  db: Db,
  paths: Paths,
  clock: Clock,
  bookIds: string[],
  only?: { copyIds: string[]; files: { id: string; createdAt: number }[] },
) {
  const requested = new Set(bookIds).size;
  const listed = new Map(only?.files.map((file) => [file.id, file.createdAt]));
  let ids = [...new Set(bookIds)];
  const files = db.transaction((tx) => {
    const found = tx
      .select({ id: book.id })
      .from(book)
      .where(inArray(book.id, ids))
      .all();
    // A book that is gone already counts as removed, so a request sent again
    // after a lost answer succeeds.
    ids = found.map((row) => row.id);
    if (ids.length === 0) return [];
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
          only && inArray(loan.copyId, only.copyIds),
        ),
      )
      .get();
    if (lent) {
      throw new ApiError(409, "copy_lent", `"${lent.title}" is lent out`, {
        bookId: lent.bookId,
      });
    }
    tx.delete(copy)
      .where(
        and(inArray(copy.bookId, ids), only && inArray(copy.id, only.copyIds)),
      )
      .run();
    return tx
      .select({ id: bookFile.id, bookId: bookFile.bookId })
      .from(bookFile)
      .where(
        and(
          inArray(bookFile.bookId, ids),
          only && inArray(bookFile.id, [...listed.keys()]),
        ),
      )
      .all();
  });
  // One failing delete must not leave the other books without copy and file,
  // which no list shows but whose ISBN stays taken: carry on, prune each book
  // whose files are gone, and report the first error at the end.
  const failures: unknown[] = [];
  const kept: string[] = [];
  const inLibrary: string[] = [];
  for (const id of ids) {
    for (const file of files.filter((f) => f.bookId === id)) {
      try {
        await removeFile(db, paths, clock, file.bookId, file.id, {
          createdAt: listed.get(file.id),
        });
      } catch (error) {
        failures.push(error);
      }
    }
    try {
      const left = await deleteBookIfUnreferenced(db, paths, clock, id);
      if (left.kept) kept.push(id);
      if (left.inLibrary) inLibrary.push(id);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw failures[0];
  return { removed: requested - kept.length, kept, inLibrary };
}
