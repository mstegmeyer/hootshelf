import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, eq, gt, isNull, ne, or, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import { type Db, type DbOrTx, sqliteErrorCode } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import {
  book,
  bookFile,
  type ebookFormats,
  reading,
  readingProgress,
} from "../../db/schema.ts";
import { moveAudiobook, removeAudiobook } from "../audiobooks/store.ts";
import {
  type AnyFileFormat,
  assertFormatFree,
  findFile,
  hashFile,
  safeName,
  unknownAuthorFolder,
} from "../files/common.ts";
import {
  clearPending,
  ebookAside,
  type PendingReplace,
  recordPending,
  temporaryPath,
} from "../files/replacements.ts";
import { deleteCoverFiles, readCover, saveCover } from "./covers.ts";
import {
  EpubError,
  type EpubMetadata,
  isEpub,
  readEpub,
  writeEpub,
} from "./epub.ts";
import { deleteUnreferencedBook } from "./service.ts";

export type FileFormat = (typeof ebookFormats)[number];
export {
  type AnyFileFormat,
  assertFormatFree,
  findFile,
  safeName,
  unknownAuthorFolder,
};

export const maxFileBytes = 300 * 1024 * 1024;

export const charactersPerPage = 1500;
export const fewestCharacters = 15_000;

/** null below `fewestCharacters`: too little text to stand for the book's pages. */
export function estimatePageCount(characters: number | null) {
  if (characters === null || characters < fewestCharacters) return null;
  return Math.round(characters / charactersPerPage);
}

export const mediaTypes: Record<FileFormat, string> = {
  epub: "application/epub+zip",
  pdf: "application/pdf",
};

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

/** An e-book file as it was uploaded, before it goes into the e-book folder. */
export type Upload = {
  format: FileFormat;
  /** Where the file waits. */
  path: string;
  size: number;
  sha256: string;
  /** The bytes of an EPUB, which is read to be rewritten; a PDF is copied as it is. */
  bytes: Uint8Array | null;
  /** What the file says about the book; EPUB only. */
  epub: EpubMetadata | null;
};

const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

/** 409 `duplicate_file` when an e-book with this hash is already in the library. */
export function assertEbookNotInLibrary(
  db: Pick<DbOrTx, "select">,
  hash: string,
) {
  const existing = db
    .select({ bookId: bookFile.bookId })
    .from(bookFile)
    .where(or(eq(bookFile.sha256, hash), eq(bookFile.uploadSha256, hash)))
    .get();
  if (existing) {
    throw new ApiError(
      409,
      "duplicate_file",
      "This file is already in the library",
      {
        bookId: existing.bookId,
      },
    );
  }
}

async function startsWithPdf(path: string) {
  const file = await open(path);
  try {
    const head = Buffer.alloc(5);
    await file.read(head, 0, 5, 0);
    return head.toString("latin1") === "%PDF-";
  } finally {
    await file.close();
  }
}

const unsupported = () =>
  new ApiError(400, "unsupported_file", "Only EPUB and PDF files can be added");

/**
 * Reads an uploaded file: a PDF only as a stream, an EPUB whole. Refuses
 * anything but EPUB and PDF, and files that are already in the library (409
 * `duplicate_file` with that book's id).
 */
export async function inspectFile(db: Db, path: string): Promise<Upload> {
  let upload: Upload;
  if (await startsWithPdf(path)) {
    upload = {
      format: "pdf",
      path,
      ...(await hashFile(path)),
      bytes: null,
      epub: null,
    };
  } else {
    const bytes = new Uint8Array(await readFile(path));
    if (!isEpub(bytes)) throw unsupported();
    let epub: EpubMetadata;
    try {
      epub = readEpub(bytes);
    } catch (error) {
      if (error instanceof EpubError) throw unsupported();
      throw error;
    }
    upload = {
      format: "epub",
      path,
      size: bytes.length,
      sha256: sha256(bytes),
      bytes,
      epub,
    };
  }
  assertEbookNotInLibrary(db, upload.sha256);
  return upload;
}

/**
 * `<Sort as>/<title>.<ext>`, with " (2)", " (3)" … when another file has the
 * name already, compared without case for case-insensitive file systems.
 */
function freePath(
  db: Db,
  ebookDir: string,
  target: { title: string; sortAs: string },
  format: FileFormat,
  file?: { id: string; path: string },
) {
  const folder = target.sortAs ? safeName(target.sortAs) : unknownAuthorFolder;
  const base = safeName(target.title);
  for (let n = 1; ; n++) {
    const path = `${folder}/${base}${n > 1 ? ` (${n})` : ""}.${format}`;
    if (file && path.toLowerCase() === file.path.toLowerCase()) return path;
    const takenByRow = db
      .select({ id: bookFile.id })
      .from(bookFile)
      .where(
        and(
          sql`${bookFile.path} = ${path} collate nocase`,
          file ? ne(bookFile.id, file.id) : undefined,
        ),
      )
      .get();
    if (!takenByRow && !existsSync(join(ebookDir, path))) return path;
  }
}

/**
 * Writes to a temporary file next to `path`, so a reader never sees half a
 * book. A path is copied, so the upload stays whole until the book has its
 * file.
 */
async function writeTempFile(path: string, from: Uint8Array | string) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = temporaryPath(dirname(path));
  try {
    if (typeof from === "string") await copyFile(from, temporary);
    else await writeFile(temporary, from);
    return temporary;
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

/**
 * Puts the temporary file at `path`, with the current file moved aside
 * first when there is one. `undo` puts both back and says whether it
 * could; `finish`, after the commit, deletes the aside.
 */
function swapper(
  ebookDir: string,
  temporary: string,
  path: string,
  aside: PendingReplace["aside"],
) {
  let asideMoved = false;
  let moved = false;
  return {
    async run() {
      if (aside) {
        await rename(join(ebookDir, aside.from), join(ebookDir, aside.path));
        asideMoved = true;
      }
      await rename(temporary, join(ebookDir, path));
      moved = true;
    },
    async undo() {
      let restored = true;
      const failed = () => {
        restored = false;
      };
      if (moved) await rm(join(ebookDir, path), { force: true }).catch(failed);
      else await rm(temporary, { force: true }).catch(() => {});
      if (aside && asideMoved) {
        await rename(
          join(ebookDir, aside.path),
          join(ebookDir, aside.from),
        ).catch(failed);
      }
      await removeEmptyFolder(ebookDir, path);
      return restored;
    },
    async finish() {
      if (!aside) return;
      await rm(join(ebookDir, aside.path), { force: true }).catch(() => {});
      if (aside.from !== path) await removeEmptyFolder(ebookDir, aside.from);
    },
  };
}

/** Keeps the folder tidy: an author folder goes with its last file. */
async function removeEmptyFolder(ebookDir: string, path: string) {
  const folder = dirname(join(ebookDir, path));
  if (folder === ebookDir) return;
  await rmdir(folder).catch(() => {});
}

function findBook(db: Db, bookId: string) {
  const found = db
    .select({
      title: book.title,
      authors: book.authors,
      sortAs: book.sortAs,
      coverPath: book.coverPath,
      pageCount: book.pageCount,
    })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!found) throw new ApiError(404, "not_found", "Book not found");
  return found;
}

/** The EPUB with the book's title, authors and, if asked, cover written in. */
async function withMetadata(
  db: Db,
  paths: Paths,
  bookId: string,
  bytes: Uint8Array,
  target: { title: string; authors: string[]; coverPath: string | null },
  withCover: boolean,
) {
  try {
    return writeEpub(bytes, {
      title: target.title,
      authors: target.authors,
      cover:
        withCover && target.coverPath
          ? new Uint8Array((await readCover(db, paths, bookId, "full")).image)
          : undefined,
    });
  } catch (error) {
    if (!(error instanceof EpubError)) throw error;
    console.warn(
      `Metadata not written into the EPUB of book ${bookId}: ${error.message}`,
    );
    return bytes;
  }
}

/**
 * Puts an uploaded file into the e-book folder as the book's file of its
 * format, replacing one of that format when `replace` is set. A book without
 * a cover takes the EPUB's; otherwise the book's cover is written into it.
 */
export async function attachFile(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  bookId: string,
  upload: Upload,
  replace = false,
) {
  const { ebookDir } = paths;
  assertFormatFree(db, bookId, upload.format, replace);

  const target = findBook(db, bookId);
  const isProtected = upload.epub?.isProtected ?? false;
  const rewritten =
    upload.bytes && upload.format === "epub" && !isProtected
      ? await withMetadata(
          db,
          paths,
          bookId,
          upload.bytes,
          target,
          Boolean(target.coverPath),
        )
      : null;

  const existing = db
    .select()
    .from(bookFile)
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, upload.format)))
    .get();
  const path = freePath(db, ebookDir, target, upload.format, existing);
  const destination = join(ebookDir, path);
  const temporary = await writeTempFile(destination, rewritten ?? upload.path);

  // The current file steps aside, so the new one may take its name.
  const current =
    existing && existsSync(join(ebookDir, existing.path))
      ? existing.path
      : null;
  const aside = current ? { path: ebookAside(current), from: current } : null;
  // Recorded first: a stop before the commit is undone at the next start.
  const pending = recordPending(db, {
    root: "ebook",
    fileId: existing?.id ?? null,
    target: path,
    aside,
  });
  const swap = swapper(ebookDir, temporary, path, aside);
  try {
    await swap.run();

    const fields = {
      path,
      size: rewritten?.length ?? upload.size,
      sha256: rewritten ? sha256(rewritten) : upload.sha256,
      uploadSha256: upload.sha256,
      isProtected,
      createdAt: clock.now(),
      createdBy: userId,
    };
    const pageCount =
      target.pageCount === null
        ? estimatePageCount(upload.epub?.characters ?? null)
        : null;
    db.transaction((tx) => {
      assertFormatFree(tx, bookId, upload.format, replace);
      const duplicate = tx
        .select({ bookId: bookFile.bookId })
        .from(bookFile)
        .where(
          and(
            or(
              eq(bookFile.sha256, upload.sha256),
              eq(bookFile.uploadSha256, upload.sha256),
            ),
            existing ? ne(bookFile.id, existing.id) : undefined,
          ),
        )
        .get();
      if (duplicate) {
        throw new ApiError(
          409,
          "duplicate_file",
          "This file is already in the library",
          { bookId: duplicate.bookId },
        );
      }
      try {
        if (existing) {
          tx.update(bookFile)
            .set(fields)
            .where(eq(bookFile.id, existing.id))
            .run();
        } else {
          tx.insert(bookFile)
            .values({ ...fields, bookId, format: upload.format })
            .run();
        }
        if (pageCount !== null) fillPageCount(tx, bookId, pageCount);
        clearPending(tx, pending);
      } catch (error) {
        const code = sqliteErrorCode(error);
        if (code === "SQLITE_CONSTRAINT_UNIQUE") {
          assertFormatFree(tx, bookId, upload.format, replace);
          throw new ApiError(
            409,
            "conflict",
            "A conflicting file was added concurrently",
          );
        }
        if (code === "SQLITE_CONSTRAINT_FOREIGNKEY") {
          throw new ApiError(409, "conflict", "The book changed concurrently");
        }
        throw error;
      }
    });
  } catch (error) {
    // Kept when the files could not be put back, for the next start to.
    if (await swap.undo()) clearPending(db, pending);
    throw error;
  }
  await swap.finish();
  if (!target.coverPath && upload.epub?.cover) {
    try {
      await saveCover(db, paths, bookId, upload.epub.cover);
    } catch (error) {
      console.warn(`Cover of the EPUB for book ${bookId} not stored: ${error}`);
    }
  }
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
      const { characters } = readEpub(new Uint8Array(await readFile(full)));
      const pageCount = estimatePageCount(characters);
      if (pageCount === null) continue;
      if (fillPageCount(db, file.bookId, pageCount)) filled++;
    } catch (error) {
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

/** Moves an e-book to `path`; a stop before the commit moves it back. */
async function moveFile(
  db: Db,
  ebookDir: string,
  file: { id: string; path: string },
  path: string,
) {
  const pending = recordPending(db, {
    root: "ebook",
    fileId: file.id,
    target: null,
    aside: { path, from: file.path },
  });
  try {
    await mkdir(dirname(join(ebookDir, path)), { recursive: true });
    await rename(join(ebookDir, file.path), join(ebookDir, path));
  } catch (error) {
    clearPending(db, pending);
    await removeEmptyFolder(ebookDir, path);
    throw error;
  }
  db.transaction((tx) => {
    tx.update(bookFile).set({ path }).where(eq(bookFile.id, file.id)).run();
    clearPending(tx, pending);
  });
  await removeEmptyFolder(ebookDir, file.path);
}

/**
 * Replaces the e-book at `path` with `bytes` and records its new size and
 * hash; a stop before the commit brings the old file back.
 */
async function rewriteFile(
  db: Db,
  ebookDir: string,
  fileId: string,
  path: string,
  bytes: Uint8Array,
) {
  const temporary = await writeTempFile(join(ebookDir, path), bytes);
  const aside = { path: ebookAside(path), from: path };
  const pending = recordPending(db, {
    root: "ebook",
    fileId,
    target: path,
    aside,
  });
  const swap = swapper(ebookDir, temporary, path, aside);
  try {
    await swap.run();
    db.transaction((tx) => {
      tx.update(bookFile)
        .set({ size: bytes.length, sha256: sha256(bytes) })
        .where(eq(bookFile.id, fileId))
        .run();
      clearPending(tx, pending);
    });
  } catch (error) {
    if (await swap.undo()) clearPending(db, pending);
    throw error;
  }
  await swap.finish();
}

/**
 * Brings the book's files in line with the catalogue: moves them when the
 * title or "Sort as" changed, and writes title, authors and (with `cover`)
 * the cover into EPUBs that are not copy-protected. Missing files are left
 * alone.
 */
export async function syncFiles(
  db: Db,
  paths: Paths,
  bookId: string,
  write: { metadata?: boolean; cover?: boolean } = {},
) {
  const { ebookDir, audiobookDir } = paths;
  const target = findBook(db, bookId);
  const files = db
    .select()
    .from(bookFile)
    .where(eq(bookFile.bookId, bookId))
    .all();
  for (const file of files) {
    if (file.format === "audio") continue;
    if (!existsSync(join(ebookDir, file.path))) continue;
    const path = freePath(db, ebookDir, target, file.format, file);
    if (path !== file.path) await moveFile(db, ebookDir, file, path);
    if (file.format !== "epub" || file.isProtected) continue;
    if (!write.metadata && !(write.cover && target.coverPath)) continue;
    const full = join(ebookDir, path);
    const bytes = await withMetadata(
      db,
      paths,
      bookId,
      new Uint8Array(await readFile(full)),
      target,
      write.cover ?? false,
    );
    await rewriteFile(db, ebookDir, file.id, path, bytes);
  }
  await moveAudiobook(db, audiobookDir, bookId);
}

/**
 * Deletes the file from disk (if it is still there) and from the catalogue.
 * The book goes too when nothing else refers to it.
 */
export async function removeFile(
  db: Db,
  paths: Paths,
  bookId: string,
  fileId: string,
) {
  const { ebookDir, audiobookDir } = paths;
  const file = findFile(db, bookId, fileId);
  let kept: boolean;
  let coverPath: string | null;
  if (file.format === "audio") {
    await removeAudiobook(db, audiobookDir, bookId, fileId);
    ({ kept, coverPath } = deleteUnreferencedBook(db, bookId));
  } else {
    await rm(join(ebookDir, file.path), { force: true });
    await removeEmptyFolder(ebookDir, file.path);
    ({ kept, coverPath } = db.transaction((tx) => {
      tx.delete(bookFile).where(eq(bookFile.id, file.id)).run();
      return deleteUnreferencedBook(tx, bookId);
    }));
  }
  if (coverPath) await deleteCoverFiles(paths, coverPath);
  return { bookKept: kept };
}

/** A download name like "The Name of the Rose.epub". */
export const downloadName = (path: string) =>
  path.slice(path.lastIndexOf("/") + 1);
