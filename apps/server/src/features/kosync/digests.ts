import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { and, eq, ne, notExists } from "drizzle-orm";
import type { Db, DbOrTx } from "../../db/client.ts";
import { book, bookFile, bookFileDigest } from "../../db/schema.ts";

const md5 = (data: string) => createHash("md5").update(data).digest("hex");

const sampleBytes = 1024;
/** Where KOReader samples a file: 0, 1 KiB, then four times as far, to 1 GiB. */
const sampleOffsets = [
  0,
  ...Array.from({ length: 11 }, (_, i) => 1024 * 4 ** i),
];

/** KOReader's "binary" digest of a file (`util.partialMD5`). */
export async function partialMd5(path: string) {
  const file = await open(path);
  try {
    const hash = createHash("md5");
    const sample = Buffer.alloc(sampleBytes);
    for (const offset of sampleOffsets) {
      const { bytesRead } = await file.read(sample, 0, sampleBytes, offset);
      if (bytesRead === 0) break;
      hash.update(sample.subarray(0, bytesRead));
    }
    return hash.digest("hex");
  } finally {
    await file.close();
  }
}

/** The name KOReader gives a book it downloads from `/opds`, without extension. */
const koreaderName = (book: { title: string; authors: string[] }) =>
  `${book.authors.join(", ") || "Unknown Author"} - ${book.title}`
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/[.\s]+$/, "");

/**
 * KOReader's "filename" digests of an e-book: under the server's name, which a
 * download keeps with "Use server filenames", and under KOReader's own.
 */
export function fileNameDigests(
  path: string,
  book: { title: string; authors: string[] },
) {
  return [basename(path), `${koreaderName(book)}${extname(path)}`].map(md5);
}

export function recordDigests(db: DbOrTx, fileId: string, digests: string[]) {
  db.insert(bookFileDigest)
    .values(digests.map((digest) => ({ fileId, digest })))
    .onConflictDoNothing()
    .run();
}

/** For e-books stored before their digests were recorded. */
export async function recordMissingDigests(db: Db, ebookDir: string) {
  const files = db
    .select({
      id: bookFile.id,
      path: bookFile.path,
      title: book.title,
      authors: book.authors,
    })
    .from(bookFile)
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .where(
      and(
        ne(bookFile.format, "audio"),
        notExists(
          db
            .select()
            .from(bookFileDigest)
            .where(eq(bookFileDigest.fileId, bookFile.id)),
        ),
      ),
    )
    .all();
  for (const file of files) {
    try {
      recordDigests(db, file.id, [
        await partialMd5(join(ebookDir, file.path)),
        ...fileNameDigests(file.path, file),
      ]);
    } catch (error) {
      console.warn(`E-book ${file.path} cannot be synced: ${error}`);
    }
  }
}
