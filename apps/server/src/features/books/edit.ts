import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { syncFiles } from "../files/service.ts";
import { saveCover } from "./covers.ts";
import { type BookInput, updateBook } from "./service.ts";

/**
 * Edits a book's metadata and ISBNs, then moves its files when the title or
 * "Sort as" changed and updates an unprotected EPUB's title and authors.
 */
export async function editBook(
  db: Db,
  paths: Paths,
  id: string,
  input: Partial<BookInput> & { sortAs?: string },
  clock?: Clock,
) {
  const { titleOrAuthorsChanged } = updateBook(db, id, input, clock);
  await syncFiles(db, paths, id, { metadata: titleOrAuthorsChanged });
}

/**
 * Stores a new cover for the book and writes it into any unprotected EPUB.
 */
export async function replaceCover(
  db: Db,
  paths: Paths,
  bookId: string,
  image: Uint8Array,
) {
  const coverPath = await saveCover(db, paths, bookId, image);
  await syncFiles(db, paths, bookId, { cover: true });
  return coverPath;
}
