import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { coverTone } from "@hootshelf/core";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { ApiError, fsErrorCode } from "../../api/errors.ts";
import type { Catalogues, Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import { book } from "../../db/schema.ts";
import { inTurn } from "../files/turns.ts";
import { downloadCover } from "../metadata/service.ts";
import { imageTypeOf } from "../uploads/image-type.ts";

export { coverUrls } from "@hootshelf/queries";

type Sharp = typeof import("sharp").default;

export type CoverSize = "full" | "thumb";

const fileName = (coverPath: string, size: CoverSize) =>
  size === "full" ? coverPath : coverPath.replace(/\.jpg$/, "-thumb.jpg");

/** Most pixels of an image: phones take pictures of up to 50 megapixels. */
export const maxCoverPixels = 8192 * 6144;
const timeoutSeconds = 30;

const invalidImage = () =>
  new ApiError(400, "invalid_image", "The file is not a readable image");

/**
 * Works with one image at a time: the image library runs on the few threads
 * that Node also reads and writes files with.
 */
const withSharp = <T>(work: (sharp: Sharp) => Promise<T>) =>
  inTurn("cover-image", async () => {
    // Loaded with the first cover: the image library takes about 6 MB, which a
    // server that stores no cover never needs.
    const { default: sharp } = await import("sharp");
    return work(sharp);
  });

async function toneOfThumbnail(sharp: Sharp, thumb: Uint8Array) {
  const pixels = await sharp(thumb)
    .resize(40, 60)
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  return coverTone(pixels);
}

/** Makes the stored sizes of a cover and finds its tone. */
const resized = (image: Uint8Array) =>
  withSharp(async (sharp) => {
    const source = sharp(image, { limitInputPixels: maxCoverPixels })
      .rotate()
      .timeout({ seconds: timeoutSeconds });
    const full = await source
      .clone()
      .resize({
        width: 1200,
        height: 1800,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 85 })
      .toBuffer();
    const thumb = await source
      .clone()
      .resize({ width: 320, withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return { full, thumb, tone: await toneOfThumbnail(sharp, thumb) };
  });

/**
 * Stores an uploaded image as the book's cover, re-encoded as JPEG, together
 * with a small thumbnail for the library grid. Replaces any previous cover.
 * 400 `invalid_image` for all but JPEG, PNG, WebP and GIF.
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

  if (!imageTypeOf(image)) throw invalidImage();
  const { full, thumb, tone } = await resized(image).catch(() => {
    throw invalidImage();
  });

  const dir = paths.coversDir;
  await mkdir(dir, { recursive: true });
  const coverPath = `${randomUUID()}.jpg`;
  await writeFile(join(dir, fileName(coverPath, "full")), full);
  await writeFile(join(dir, fileName(coverPath, "thumb")), thumb);
  db.update(book)
    .set({ coverPath, coverTone: tone })
    .where(eq(book.id, bookId))
    .run();
  if (row.coverPath) await deleteCoverFiles(paths, row.coverPath);
  return coverPath;
}

/**
 * Stores a cover that a lookup found. One that cannot be had is only logged:
 * the book is as good without it.
 */
export async function storeCoverFromUrl(
  db: Db,
  paths: Paths,
  catalogues: Catalogues,
  bookId: string,
  coverUrl: string,
) {
  try {
    const { bytes } = await downloadCover(catalogues, coverUrl);
    // Someone may have chosen a cover while this one was on its way.
    const current = db
      .select({ coverPath: book.coverPath })
      .from(book)
      .where(eq(book.id, bookId))
      .get();
    if (current?.coverPath) return;
    await saveCover(db, paths, bookId, bytes);
  } catch (error) {
    console.warn(`Cover for book ${bookId} not stored: ${error}`);
  }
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
    if (fsErrorCode(error) === "ENOENT") {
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
  db.update(book)
    .set({ coverPath: null, coverTone: null })
    .where(eq(book.id, bookId))
    .run();
  await deleteCoverFiles(paths, row.coverPath);
}

export async function deleteCoverFiles(paths: Paths, coverPath: string) {
  for (const size of ["full", "thumb"] as const) {
    await rm(join(paths.coversDir, fileName(coverPath, size)), {
      force: true,
    });
  }
}

const coverTonesFilledKey = "cover_tones_filled";

/**
 * Finds the tones of the covers from before tones were kept. Only a finished
 * run is remembered: after a stop the next start goes on with what is left. So
 * it does when none could be read, as while the covers' folder is not there.
 */
export async function fillCoverTonesOnce(db: Db, paths: Paths) {
  if (getMeta(db, coverTonesFilledKey)) return;
  const covers = db
    .select({ bookId: book.id, coverPath: sql<string>`${book.coverPath}` })
    .from(book)
    .where(and(isNotNull(book.coverPath), isNull(book.coverTone)))
    .all();
  let read = 0;
  const unreadable: string[] = [];
  for (const { bookId, coverPath } of covers) {
    const file = join(paths.coversDir, fileName(coverPath, "thumb"));
    // The book may get another cover, or go, before this one is read.
    const hasItStill = and(eq(book.id, bookId), eq(book.coverPath, coverPath));
    const tone = await withSharp(async (sharp) =>
      toneOfThumbnail(sharp, await readFile(file)),
    ).catch((error) => {
      if (db.select({ id: book.id }).from(book).where(hasItStill).get())
        unreadable.push(`Tone of cover ${coverPath} not found: ${error}`);
      return undefined;
    });
    if (tone !== undefined) read++;
    if (!tone) continue;
    db.update(book)
      // For OPDS readers the book is as it was.
      .set({ coverTone: tone, updatedAt: sql`${book.updatedAt}` })
      .where(hasItStill)
      .run();
  }
  if (unreadable.length > 0 && read === 0) {
    console.warn(
      `None of the covers without a tone (${unreadable.length}) could be read, the next start tries again. ${unreadable[0]}`,
    );
    return;
  }
  for (const warning of unreadable) console.warn(warning);
  setMeta(db, coverTonesFilledKey, "1");
}
