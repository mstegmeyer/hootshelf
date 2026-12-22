import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { and, eq, gt, isNull } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import { book, bookFile, reading, readingProgress } from "../../db/schema.ts";
import { readEpubFile } from "./epub-files.ts";

export const charactersPerPage = 1500;
export const fewestCharacters = 15_000;

/** null below `fewestCharacters`: too little text to stand for the book's pages. */
export function estimatePageCount(characters: number | null) {
  if (characters === null || characters < fewestCharacters) return null;
  return Math.round(characters / charactersPerPage);
}

/**
 * Sets the page count of a book that has none, unless a page beyond it is
 * already logged. One conditional update, so a count saved meanwhile stays.
 * Returns whether the book changed.
 */
export function fillPageCount(
  db: Pick<DbOrTx, "select" | "update">,
  bookId: string,
  pageCount: number,
) {
  const loggedBeyond = db
    .select({ id: readingProgress.id })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .where(and(eq(reading.bookId, bookId), gt(readingProgress.page, pageCount)))
    .limit(1)
    .get();
  if (loggedBeyond) return false;
  return (
    db
      .update(book)
      .set({ pageCount })
      .where(and(eq(book.id, bookId), isNull(book.pageCount)))
      .run().changes > 0
  );
}

/** Fills the page count of books that have an unprotected EPUB and none; returns how many. */
export async function estimateMissingPageCounts(db: Db, ebookDir: string) {
  const files = db
    .select({ bookId: bookFile.bookId, path: bookFile.path })
    .from(bookFile)
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .where(
      and(
        eq(bookFile.format, "epub"),
        eq(bookFile.isProtected, false),
        isNull(book.pageCount),
      ),
    )
    .all();
  let filled = 0;
  for (const file of files) {
    const full = join(ebookDir, file.path);
    if (!existsSync(full)) continue;
    try {
      const { epub } = await readEpubFile(full);
      const pageCount = estimatePageCount(epub.characters);
      if (pageCount === null) continue;
      if (fillPageCount(db, file.bookId, pageCount)) filled++;
    } catch (error) {
      // The server is shutting down: the next start goes over the files again.
      if (error instanceof ApiError && error.status === 503) throw error;
      console.warn(`Page count of ${file.path} not estimated: ${error}`);
    }
  }
  return filled;
}

// Old marker file from before `meta` existed; kept only to migrate it once.
const estimatedMarker = "page-counts-estimated";
const pageCountsEstimatedKey = "page_counts_estimated";

/** `estimateMissingPageCounts` for the first start only; a failed pass leaves no record. */
export async function estimateMissingPageCountsOnce(db: Db, paths: Paths) {
  if (getMeta(db, pageCountsEstimatedKey)) return;
  const marker = join(paths.dataDir, estimatedMarker);
  if (existsSync(marker)) {
    setMeta(db, pageCountsEstimatedKey, "1");
    await rm(marker, { force: true });
    return;
  }
  await estimateMissingPageCounts(db, paths.ebookDir);
  setMeta(db, pageCountsEstimatedKey, "1");
}
