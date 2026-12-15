import { eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { DbOrTx } from "../../db/client.ts";
import { book } from "../../db/schema.ts";

export const bookNotFound = () =>
  new ApiError(404, "not_found", "Book not found");

/**
 * A book's fields the file and reading services need; 404 `not_found` when
 * it is gone. Lives apart from the books service, which the stores import.
 */
export function findBook(db: DbOrTx, bookId: string) {
  const found = db
    .select({
      id: book.id,
      title: book.title,
      authors: book.authors,
      sortAs: book.sortAs,
      coverPath: book.coverPath,
      pageCount: book.pageCount,
      duration: book.duration,
    })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!found) throw bookNotFound();
  return found;
}
