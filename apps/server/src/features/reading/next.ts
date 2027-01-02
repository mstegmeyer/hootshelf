import * as queries from "@hootshelf/queries";
import type { Db } from "../../db/client.ts";
import { findBook } from "../books/find.ts";
import { librarySource } from "../books/library.ts";

/** What the user could read after this book. */
export function nextBooks(db: Db, userId: string, bookId: string) {
  findBook(db, bookId);
  return queries.nextBooks(db, librarySource, userId, bookId);
}
