import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Catalogues, Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { saveCover } from "../books/covers.ts";
import { downloadCover, lookupIsbn } from "../metadata/service.ts";

type Printed = { bookId: string; isbn: string };

export async function lookUpDemoCover(
  catalogues: Catalogues,
  isbn: string,
): Promise<Uint8Array | null> {
  try {
    const found = await lookupIsbn(catalogues, isbn);
    if (typeof found === "string") {
      console.warn(`No demo cover for ${isbn}: ${found}`);
      return null;
    }
    if (!found.coverUrl) {
      console.warn(`No demo cover for ${isbn}: the catalogues list no cover`);
      return null;
    }
    return (await downloadCover(catalogues, found.coverUrl)).bytes;
  } catch (error) {
    console.warn(`No demo cover for ${isbn}: ${error}`);
    return null;
  }
}

/**
 * Gives the printed books their covers, from the cache in DATA_DIR when it
 * has them and from the catalogues otherwise. Never throws: a book without a
 * cover is fine, and the next reset tries again.
 */
export async function addDemoCovers(
  db: Db,
  paths: Paths,
  catalogues: Catalogues,
  books: Printed[],
  fetchCover = (isbn: string) => lookUpDemoCover(catalogues, isbn),
): Promise<void> {
  const cache = join(paths.demoCacheDir, "covers");
  for (const { bookId, isbn } of books) {
    const file = join(cache, isbn);
    const cached = await readFile(file).catch(() => null);
    try {
      const image = cached ?? (await fetchCover(isbn));
      if (!image) continue;
      if (!cached) {
        await mkdir(cache, { recursive: true });
        await writeFile(file, image);
      }
      await saveCover(db, paths, bookId, image);
    } catch (error) {
      console.warn(`Demo cover for ${isbn} not stored: ${error}`);
      // A broken cached copy would be trusted again after every reset.
      if (cached) await rm(file, { force: true });
    }
  }
}
