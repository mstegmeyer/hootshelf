import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { asc, eq } from "drizzle-orm";
import sharp from "sharp";
import { ApiError } from "../../api/errors.ts";
import type { Catalogues, Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { book, bookIdentifier } from "../../db/schema.ts";
import { downloadCover, lookupIsbn } from "../metadata/service.ts";

export type CoverSize = "full" | "thumb";

const fileName = (coverPath: string, size: CoverSize) =>
  size === "full" ? coverPath : coverPath.replace(/\.jpg$/, "-thumb.jpg");

export const coverUrls = (bookId: string, coverPath: string | null) =>
  coverPath
    ? {
        coverUrl: `/api/v1/books/${bookId}/cover?v=${coverPath}`,
        thumbnailUrl: `/api/v1/books/${bookId}/cover?size=thumb&v=${coverPath}`,
      }
    : { coverUrl: null, thumbnailUrl: null };

/**
 * Stores an uploaded image as the book's cover, re-encoded as JPEG, together
 * with a small thumbnail for the library grid. Replaces any previous cover.
 */
export async function saveCover(
  db: Db,
  paths: Paths,
  bookId: string,
  image: Uint8Array,
) {
  const row = db
    .select({ coverPath: book.coverPath })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!row) throw new ApiError(404, "not_found", "Book not found");

  let full: Buffer;
  let thumb: Buffer;
  try {
    const source = sharp(image).rotate();
    full = await source
      .clone()
      .resize({
        width: 1200,
        height: 1800,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 85 })
      .toBuffer();
    thumb = await source
      .clone()
      .resize({ width: 320, withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch {
    throw new ApiError(
      400,
      "invalid_image",
      "The file is not a readable image",
    );
  }

  const dir = paths.coversDir;
  await mkdir(dir, { recursive: true });
  const coverPath = `${randomUUID()}.jpg`;
  await writeFile(join(dir, fileName(coverPath, "full")), full);
  await writeFile(join(dir, fileName(coverPath, "thumb")), thumb);
  db.update(book).set({ coverPath }).where(eq(book.id, bookId)).run();
  if (row.coverPath) await deleteCoverFiles(paths, row.coverPath);
  return coverPath;
}

/**
 * Looks up the book's ISBNs in turn and stores the first cover the catalogues
 * have, as `saveCover` does. 404 `cover_not_found` when none has one, 502
 * `metadata_unavailable` when a lookup could not reach them.
 */
export async function lookUpCover(
  db: Db,
  paths: Paths,
  catalogues: Catalogues,
  bookId: string,
) {
  const exists = db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!exists) throw new ApiError(404, "not_found", "Book not found");
  const identifiers = db
    .select({ isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .where(eq(bookIdentifier.bookId, bookId))
    .orderBy(asc(bookIdentifier.isbn13))
    .all();
  let unreachable = false;
  for (const { isbn13 } of identifiers) {
    const found = await lookupIsbn(catalogues, isbn13);
    if (found === "unavailable") unreachable = true;
    if (typeof found === "string" || !found.coverUrl) continue;
    try {
      const { bytes } = await downloadCover(catalogues, found.coverUrl);
      await saveCover(db, paths, bookId, bytes);
      return;
    } catch (error) {
      console.warn(`Cover ${found.coverUrl} not stored: ${error}`);
    }
  }
  if (unreachable) {
    throw new ApiError(
      502,
      "metadata_unavailable",
      "No metadata source could be reached",
    );
  }
  throw new ApiError(
    404,
    "cover_not_found",
    "No catalogue has a cover for this book",
  );
}

export async function readCover(
  db: Db,
  paths: Paths,
  bookId: string,
  size: CoverSize,
) {
  const row = db
    .select({ coverPath: book.coverPath })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!row?.coverPath) {
    throw new ApiError(404, "not_found", "This book has no cover");
  }
  let image: Buffer;
  try {
    image = await readFile(
      join(paths.coversDir, fileName(row.coverPath, size)),
    );
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT"
    ) {
      throw new ApiError(404, "not_found", "The cover file is missing");
    }
    throw error;
  }
  return { image, coverPath: row.coverPath };
}

/** Removes the book's cover: its files go and the book has none. */
export async function removeCover(db: Db, paths: Paths, bookId: string) {
  const row = db
    .select({ coverPath: book.coverPath })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!row) throw new ApiError(404, "not_found", "Book not found");
  if (!row.coverPath) return;
  db.update(book).set({ coverPath: null }).where(eq(book.id, bookId)).run();
  await deleteCoverFiles(paths, row.coverPath);
}

export async function deleteCoverFiles(paths: Paths, coverPath: string) {
  for (const size of ["full", "thumb"] as const) {
    await rm(join(paths.coversDir, fileName(coverPath, size)), {
      force: true,
    });
  }
}
