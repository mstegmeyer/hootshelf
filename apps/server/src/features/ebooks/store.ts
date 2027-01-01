import { existsSync, statSync } from "node:fs";
import { copyFile, mkdir, open, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, eq, ne } from "drizzle-orm";
import {
  ApiError,
  fsErrorCode,
  throwConstraintConflict,
} from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { bookFile } from "../../db/schema.ts";
import { readCover, saveCover } from "../books/covers.ts";
import { EpubError, type EpubMetadata } from "../books/epub.ts";
import { readEpubFile, writeEpubFile } from "../books/epub-files.ts";
import { findBook } from "../books/find.ts";
import { estimatePageCount, fillPageCount } from "../books/page-count.ts";
import { getFilePatterns } from "../file-patterns/service.ts";
import {
  assertFolderThere,
  assertFormatFree,
  assertNotInLibrary,
  type Expected,
  type FileFormat,
  findFile,
  hashFile,
  removeEmptyParents,
} from "../files/common.ts";
import { movePath } from "../files/move.ts";
import { bookNames, freeEbookPath } from "../files/names.ts";
import {
  clearPending,
  ebookAside,
  recordPending,
  temporaryPath,
  undoPending,
} from "../files/replacements.ts";
import { inTurn } from "../files/turns.ts";
import {
  fileNameDigests,
  partialMd5,
  recordDigests,
} from "../kosync/digests.ts";
import { relocateMarks } from "../marks/relocate.ts";

export const maxFileBytes = 300 * 1024 * 1024;

/** An e-book file ready to go into the e-book folder. */
export type Staged = {
  format: FileFormat;
  /** Where the file waits. */
  path: string;
  size: number;
  sha256: string;
  /** What the file says about the book; EPUB only. */
  epub: EpubMetadata | null;
};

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

/**
 * Callers name only files with an e-book extension, so a file that is no
 * readable EPUB or PDF is a damaged one, not a wrong type.
 */
const unreadable = () =>
  new ApiError(400, "unreadable_file", "The e-book file could not be read");

/** An upload may be discarded, or be used up by another request, while its file waits. */
const gone = () => new ApiError(404, "not_found", "The e-book file is gone");

/**
 * Reads an e-book file: a PDF only as a stream, an EPUB whole. Refuses
 * anything but a readable EPUB or PDF with 400 `unreadable_file`.
 */
export async function readEbookFile(path: string): Promise<Staged> {
  if (await startsWithPdf(path)) {
    return { format: "pdf", path, ...(await hashFile(path)), epub: null };
  }
  try {
    return { format: "epub", path, ...(await readEpubFile(path)) };
  } catch (error) {
    if (error instanceof EpubError) throw unreadable();
    if (fsErrorCode(error) === "ENOENT") throw gone();
    throw error;
  }
}

/**
 * Reads an uploaded file as `readEbookFile` does, and refuses files that are
 * already in the library (409 `duplicate_file` with that book's id).
 */
export async function inspectFile(db: Db, path: string): Promise<Staged> {
  const staged = await readEbookFile(path);
  assertNotInLibrary(db, "ebook", [staged.sha256]);
  if (!existsSync(path)) throw gone();
  return staged;
}

/** Removes a temporary file that does not become the book, and its folder if empty. */
async function discardTempFile(
  ebookDir: string,
  path: string,
  temporary: string,
) {
  // One that cannot be removed goes at the next start.
  await rm(temporary, { force: true }).catch(() => {});
  await inTurn(names, () => removeEmptyParents(ebookDir, path));
}

/**
 * Has `write` fill a temporary file next to `path`, so a reader never sees
 * half a book, and removes it when that fails. The file is there, empty, from
 * the moment its folder is, so that nothing removes the folder meanwhile.
 */
async function writeTempFile<T>(
  ebookDir: string,
  path: string,
  write: (temporary: string) => Promise<T>,
) {
  const temporary = temporaryPath(dirname(join(ebookDir, path)));
  try {
    await inTurn(names, async () => {
      await mkdir(dirname(temporary), { recursive: true });
      await writeFile(temporary, "");
    });
    return { temporary, written: await write(temporary) };
  } catch (error) {
    await discardTempFile(ebookDir, path, temporary);
    throw error;
  }
}

/**
 * Puts the e-book at `temporary` at `path`, with the current one moved aside
 * first when there is one. `undo` puts the current one back and says whether
 * it could, but leaves the temporary file to the caller; `finish`, after the
 * commit, deletes the aside.
 */
function ebookSwapper(
  ebookDir: string,
  temporary: string,
  path: string,
  aside: { path: string; from: string } | null,
) {
  const onDisk = (name: string) => join(ebookDir, name);
  let isAsideMoved = false;
  let isPlaced = false;
  return {
    async run() {
      if (aside) {
        await movePath(onDisk(aside.from), onDisk(aside.path));
        isAsideMoved = true;
      }
      // Not always the folder of the temporary file, see `storeInTurn`.
      await mkdir(dirname(onDisk(path)), { recursive: true });
      await rename(temporary, onDisk(path));
      isPlaced = true;
    },
    async undo() {
      let restored = true;
      const failed = () => {
        restored = false;
      };
      if (isPlaced) await rm(onDisk(path), { force: true }).catch(failed);
      if (aside && isAsideMoved) {
        await movePath(onDisk(aside.path), onDisk(aside.from)).catch(failed);
      }
      await removeEmptyParents(ebookDir, path);
      return restored;
    },
    async finish() {
      if (!aside) return;
      await rm(onDisk(aside.path), { force: true }).catch(() => {});
      if (aside.from !== path) await removeEmptyParents(ebookDir, aside.from);
    },
  };
}

/**
 * Writes the EPUB at `from` to `to` with the book's title, authors and, if
 * asked, cover in it; null, and nothing written, when it cannot take them.
 */
async function writeWithMetadata(
  db: Db,
  paths: Paths,
  target: ReturnType<typeof findBook>,
  from: string,
  to: string,
  withCover: boolean,
) {
  const cover =
    withCover && target.coverPath
      ? new Uint8Array((await readCover(db, paths, target.id, "full")).image)
      : undefined;
  try {
    return await writeEpubFile(from, to, {
      title: target.title,
      authors: target.authors,
      cover,
    });
  } catch (error) {
    if (!(error instanceof EpubError)) throw error;
    console.warn(
      `Metadata not written into the EPUB of book ${target.id}: ${error.message}`,
    );
    return null;
  }
}

// Writing an EPUB takes long, so the changes to one book's e-books take turns:
// each finds the files and the catalogue as the one before left them. Books
// that may get the same file name take turns from finding a free one to
// having it, which is short. Making a folder and putting something into it,
// and removing empty ones, take these turns too, always inside a book's.
const names = "ebook names";

/**
 * Whether the file at the e-book's path is another book's by now. The row does
 * not know it after a database from before a move was restored, but the size
 * of the file tells.
 */
function isOfAnother(
  db: Db,
  ebookDir: string,
  { id, path, size }: { id: string; path: string; size: number },
) {
  const found = statSync(join(ebookDir, path), { throwIfNoEntry: false });
  if (!found || found.size === size) return false;
  const other = db
    .select({ id: bookFile.id })
    .from(bookFile)
    .where(
      and(
        ne(bookFile.id, id),
        ne(bookFile.format, "audio"),
        eq(bookFile.size, found.size),
      ),
    )
    .get();
  return other !== undefined;
}

/** For the start of every change of a stored e-book, in the book's turn. */
const undoLeftOver = (db: Db, ebookDir: string, fileId: string) =>
  inTurn(names, () => undoPending(db, ebookDir, fileId));

/**
 * Puts an uploaded file into the e-book folder as the book's file of its
 * format, replacing one of that format when `replace` is set. A book without
 * a cover takes the EPUB's; otherwise the book's cover is written into it.
 */
export function storeEbook(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  bookId: string,
  staged: Staged,
  replace = false,
) {
  return inTurn(bookId, () =>
    storeInTurn(db, paths, clock, userId, bookId, staged, replace),
  );
}

async function storeInTurn(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  bookId: string,
  staged: Staged,
  replace: boolean,
) {
  const { ebookDir } = paths;
  assertFormatFree(db, bookId, staged.format, replace);

  const target = findBook(db, bookId);
  const isProtected = staged.epub?.isProtected ?? false;
  const existing = db
    .select()
    .from(bookFile)
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, staged.format)))
    .get();
  if (existing) await undoLeftOver(db, ebookDir, existing.id);
  const isPlaceTaken = existing && isOfAnother(db, ebookDir, existing);
  const named = bookNames(db, bookId);
  const { ebook: pattern } = getFilePatterns(db);
  const place = () =>
    freeEbookPath(
      db,
      paths,
      named,
      pattern,
      staged.format,
      isPlaceTaken ? { id: existing.id } : existing,
    );
  const planned = place();
  const { temporary, written: rewritten } = await writeTempFile(
    ebookDir,
    planned,
    async (to) => {
      const written =
        staged.format === "epub" && !isProtected
          ? await writeWithMetadata(db, paths, target, staged.path, to, true)
          : null;
      if (written) return written;
      // Copied, so the upload stays whole until the book has its file.
      await copyFile(staged.path, to);
      return null;
    },
  ).catch((error) => {
    assertNotInLibrary(db, "ebook", [staged.sha256], existing?.id);
    throw fsErrorCode(error) === "ENOENT" ? gone() : error;
  });
  await inTurn(names, async () => {
    // Of the upload too: a download from before the metadata was written has it.
    const contentDigests = [await partialMd5(staged.path)];
    if (rewritten) contentDigests.push(await partialMd5(temporary));
    const path = place();

    // The current file steps aside, so the new one may take its name.
    const current =
      existing && !isPlaceTaken && existsSync(join(ebookDir, existing.path))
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
    const swap = ebookSwapper(ebookDir, temporary, path, aside);
    try {
      await swap.run();

      const fields = {
        path,
        size: rewritten?.size ?? staged.size,
        sha256: rewritten?.sha256 ?? staged.sha256,
        uploadSha256: staged.sha256,
        isProtected,
        createdAt: clock.now(),
        createdBy: userId,
      };
      const pageCount =
        target.pageCount === null
          ? estimatePageCount(staged.epub?.characters ?? null)
          : null;
      db.transaction((tx) => {
        assertFormatFree(tx, bookId, staged.format, replace);
        assertNotInLibrary(tx, "ebook", [staged.sha256], existing?.id);
        try {
          const { id } = existing
            ? tx
                .update(bookFile)
                .set(fields)
                .where(eq(bookFile.id, existing.id))
                .returning({ id: bookFile.id })
                .get()
            : tx
                .insert(bookFile)
                .values({ ...fields, bookId, format: staged.format })
                .returning({ id: bookFile.id })
                .get();
          recordDigests(tx, id, [
            ...contentDigests,
            ...fileNameDigests(path, target),
          ]);
          if (pageCount !== null) fillPageCount(tx, bookId, pageCount);
          clearPending(tx, pending);
        } catch (error) {
          throwConstraintConflict(error, {
            unique: "A conflicting file was added concurrently",
            foreignKey: "The book changed concurrently",
            afterUnique: () =>
              assertFormatFree(tx, bookId, staged.format, replace),
          });
        }
      });
    } catch (error) {
      // Kept when the files could not be put back, for the next start to.
      if (await swap.undo()) clearPending(db, pending);
      throw error;
    }
    await swap.finish();
    // An audiobook that left meanwhile can have freed a folder with a better name.
    await removeEmptyParents(ebookDir, planned);
  }).catch(async (error) => {
    await discardTempFile(ebookDir, planned, temporary);
    throw error;
  });
  await relocateMarks(db, paths, bookId, staged.format);
  // Asked again: a cover set meanwhile stays.
  const hasCover = target.coverPath || findBook(db, bookId).coverPath;
  if (!hasCover && staged.epub?.cover) {
    try {
      await saveCover(db, paths, bookId, staged.epub.cover);
    } catch (error) {
      console.warn(`Cover of the EPUB for book ${bookId} not stored: ${error}`);
    }
  }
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
    await removeEmptyParents(ebookDir, path);
    throw error;
  }
  db.transaction((tx) => {
    tx.update(bookFile).set({ path }).where(eq(bookFile.id, file.id)).run();
    clearPending(tx, pending);
  });
  await removeEmptyParents(ebookDir, file.path);
}

/**
 * Replaces the e-book at `path` with the one at `temporary` and records its
 * size and hash; a stop before the commit brings the old file back.
 */
async function rewriteFile(
  db: Db,
  ebookDir: string,
  fileId: string,
  path: string,
  temporary: string,
  written: { size: number; sha256: string },
) {
  const aside = { path: ebookAside(path), from: path };
  const digest = await partialMd5(temporary);
  const pending = recordPending(db, {
    root: "ebook",
    fileId,
    target: path,
    aside,
  });
  const swap = ebookSwapper(ebookDir, temporary, path, aside);
  try {
    await swap.run();
    db.transaction((tx) => {
      tx.update(bookFile).set(written).where(eq(bookFile.id, fileId)).run();
      recordDigests(tx, fileId, [digest]);
      clearPending(tx, pending);
    });
  } catch (error) {
    if (await swap.undo()) clearPending(db, pending);
    throw error;
  }
  await swap.finish();
}

/**
 * Moves the book's e-books to where the pattern wants them. Missing files are
 * left alone; the answer is how many.
 */
export function syncEbooks(db: Db, paths: Paths, bookId: string) {
  return inTurn(bookId, () => syncInTurn(db, paths, bookId));
}

async function syncInTurn(db: Db, paths: Paths, bookId: string) {
  const { ebookDir } = paths;
  const target = findBook(db, bookId);
  const named = bookNames(db, bookId);
  const { ebook: pattern } = getFilePatterns(db);
  const files = db
    .select()
    .from(bookFile)
    .where(eq(bookFile.bookId, bookId))
    .all();
  let missing = 0;
  for (const file of files) {
    const { format } = file;
    if (format === "audio") continue;
    await undoLeftOver(db, ebookDir, file.id);
    if (!existsSync(join(ebookDir, file.path))) {
      missing++;
      continue;
    }
    const path = await inTurn(names, async () => {
      const free = freeEbookPath(db, paths, named, pattern, format, file);
      if (free !== file.path) await moveFile(db, ebookDir, file, free);
      return free;
    });
    // The authors are in KOReader's name even where the path stays.
    recordDigests(db, file.id, fileNameDigests(path, target));
  }
  return missing;
}

/**
 * Writes the book's title, authors and (with `cover`) cover into its EPUB,
 * unless that is copy-protected or missing.
 */
export function writeIntoEpub(
  db: Db,
  paths: Paths,
  bookId: string,
  { cover = false } = {},
) {
  return inTurn(bookId, async () => {
    const { ebookDir } = paths;
    const target = findBook(db, bookId);
    const file = db
      .select()
      .from(bookFile)
      .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, "epub")))
      .get();
    if (!file || file.isProtected) return;
    await undoLeftOver(db, ebookDir, file.id);
    const { path } = file;
    if (!existsSync(join(ebookDir, path)) || isOfAnother(db, ebookDir, file)) {
      return;
    }
    const { temporary, written } = await writeTempFile(ebookDir, path, (to) =>
      writeWithMetadata(db, paths, target, join(ebookDir, path), to, cover),
    );
    if (!written) return discardTempFile(ebookDir, path, temporary);
    await inTurn(names, () =>
      rewriteFile(db, ebookDir, file.id, path, temporary, written),
    ).catch(async (error) => {
      await discardTempFile(ebookDir, path, temporary);
      throw error;
    });
  });
}

/**
 * Deletes the e-book file from disk, unless the file there is another book's
 * by now, then its row. A file that is not as expected, even if it changed
 * while this waited its turn, stays. Whether it was deleted.
 */
export function removeEbook(
  db: Db,
  ebookDir: string,
  bookId: string,
  fileId: string,
  { createdAt, missing }: Expected = {},
) {
  return inTurn(bookId, async () => {
    const file = findFile(db, bookId, fileId);
    if (createdAt !== undefined && file.createdAt !== createdAt) return false;
    if (missing) assertFolderThere(db, ebookDir, file);
    await undoLeftOver(db, ebookDir, file.id);
    if (missing && existsSync(join(ebookDir, file.path))) return false;
    if (!isOfAnother(db, ebookDir, file)) {
      await rm(join(ebookDir, file.path), { force: true });
    }
    await inTurn(names, () => removeEmptyParents(ebookDir, file.path));
    db.delete(bookFile).where(eq(bookFile.id, file.id)).run();
    return true;
  });
}
