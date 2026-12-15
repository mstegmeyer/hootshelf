import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { ApiError } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { book } from "../../db/schema.ts";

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
