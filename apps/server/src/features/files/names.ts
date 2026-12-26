import { existsSync } from "node:fs";
import { join } from "node:path";
import { type BookNames, fileParts } from "@hootshelf/core";
import { and, eq, ne, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { book, bookFile, series } from "../../db/schema.ts";
import { bookNotFound } from "../books/find.ts";
import type { FileFormat } from "./common.ts";

/** What a pattern can name a book's files by. */
export function bookNames(db: Db, bookId: string): BookNames {
  const found = db
    .select({
      authors: book.authors,
      authorSort: book.sortAs,
      title: book.title,
      series: series.name,
      number: book.seriesPosition,
      year: book.publishedYear,
      language: book.language,
    })
    .from(book)
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(eq(book.id, bookId))
    .get();
  if (!found) throw bookNotFound();
  const { authors, ...names } = found;
  return { author: authors[0] ?? "", ...names };
}

/**
 * The place `pattern` gives the e-book, with " (2)", " (3)" … on the file's
 * name when another stored file has it already, compared without case for
 * case-insensitive file systems.
 */
export function freeEbookPath(
  db: Db,
  ebookDir: string,
  names: BookNames,
  pattern: string,
  format: FileFormat,
  current?: { id: string; path: string },
) {
  const base = fileParts(pattern, names).join("/");
  for (let n = 1; ; n++) {
    const path = `${base}${n > 1 ? ` (${n})` : ""}.${format}`;
    if (current && path.toLowerCase() === current.path.toLowerCase()) {
      return path;
    }
    const takenByRow = db
      .select({ id: bookFile.id })
      .from(bookFile)
      .where(
        and(
          sql`${bookFile.path} = ${path} collate nocase`,
          current ? ne(bookFile.id, current.id) : undefined,
        ),
      )
      .get();
    if (!takenByRow && !existsSync(join(ebookDir, path))) return path;
  }
}
