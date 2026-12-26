import { existsSync } from "node:fs";
import { join } from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { audioChapter, audioTrack, book, bookFile } from "../../db/schema.ts";
import { removeAudiobook, syncAudiobook } from "../audiobooks/store.ts";
import { deleteCoverFiles } from "../books/covers.ts";
import { deleteUnreferencedBook } from "../books/service.ts";
import { removeEbook, syncEbooks } from "../ebooks/store.ts";
import { type FileFormat, findFile } from "./common.ts";

export const mediaTypes: Record<FileFormat, string> = {
  epub: "application/epub+zip",
  pdf: "application/pdf",
};

/** A download name like "The Name of the Rose.epub". */
export const downloadName = (path: string) =>
  path.slice(path.lastIndexOf("/") + 1);

export const trackUrl = (fileId: string, position: number) =>
  `/api/v1/files/${fileId}/tracks/${position}`;

export function findFileById(db: Db, fileId: string) {
  const file = db.select().from(bookFile).where(eq(bookFile.id, fileId)).get();
  if (!file) throw new ApiError(404, "not_found", "File not found");
  return file;
}

/** Metadata for a stored file and its book, for opening it directly by id. */
export function fileInfo(db: Db, paths: Paths, fileId: string) {
  const found = db
    .select({
      id: bookFile.id,
      bookId: bookFile.bookId,
      format: bookFile.format,
      path: bookFile.path,
      isProtected: bookFile.isProtected,
      title: book.title,
      authors: book.authors,
      pageCount: book.pageCount,
    })
    .from(bookFile)
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .where(eq(bookFile.id, fileId))
    .get();
  if (!found) throw new ApiError(404, "not_found", "File not found");
  const root = found.format === "audio" ? paths.audiobookDir : paths.ebookDir;
  return {
    id: found.id,
    bookId: found.bookId,
    format: found.format,
    isProtected: found.isProtected,
    missing: !existsSync(join(root, found.path)),
    url: found.format === "audio" ? null : `/api/v1/files/${found.id}`,
    title: found.title,
    authors: found.authors,
    pageCount: found.pageCount,
  };
}

/** The tracks and chapters of an audiobook; an e-book has none: 400 `not_audiobook`. */
export function audiobookDetail(db: Db, fileId: string) {
  const file = findFileById(db, fileId);
  if (file.format !== "audio") {
    throw new ApiError(400, "not_audiobook", "The file is not an audiobook");
  }
  const tracks = db
    .select()
    .from(audioTrack)
    .where(eq(audioTrack.fileId, fileId))
    .orderBy(asc(audioTrack.position))
    .all();
  const chapters = db
    .select()
    .from(audioChapter)
    .where(eq(audioChapter.fileId, fileId))
    .orderBy(asc(audioChapter.position))
    .all();
  return {
    fileId,
    bookId: file.bookId,
    duration: tracks.reduce((sum, t) => sum + t.duration, 0),
    tracks: tracks.map((t) => ({
      position: t.position,
      title: t.title,
      duration: t.duration,
      size: t.size,
      url: trackUrl(fileId, t.position),
    })),
    chapters: chapters.map((ch) => ({
      position: ch.position,
      title: ch.title,
      start: ch.start,
    })),
  };
}

export function findTrack(db: Db, fileId: string, position: number) {
  const track = db
    .select()
    .from(audioTrack)
    .where(
      and(eq(audioTrack.fileId, fileId), eq(audioTrack.position, position)),
    )
    .get();
  if (!track) throw new ApiError(404, "not_found", "The track does not exist");
  return track;
}

/**
 * Brings the book's files in line with the catalogue: moves them when their
 * names changed, and writes title, authors and (with `cover`)
 * the cover into EPUBs that are not copy-protected. Missing files are left
 * alone, and so is an audiobook when any of its tracks is missing; `missing`
 * counts them.
 */
export async function syncFiles(
  db: Db,
  paths: Paths,
  bookId: string,
  write: { metadata?: boolean; cover?: boolean } = {},
) {
  const missingEbooks = await syncEbooks(db, paths, bookId, write);
  const audiobook = await syncAudiobook(db, paths, bookId);
  return { missing: missingEbooks + (audiobook === "missing" ? 1 : 0) };
}

/**
 * Deletes the file from disk (if it is still there) and from the catalogue.
 * The book goes too when nothing else refers to it. With `createdAt`, a file
 * that was replaced since then stays.
 */
export async function removeFile(
  db: Db,
  paths: Paths,
  bookId: string,
  fileId: string,
  createdAt?: number,
) {
  const { ebookDir, audiobookDir } = paths;
  const file = findFile(db, bookId, fileId);
  const removed =
    file.format === "audio"
      ? await removeAudiobook(db, audiobookDir, bookId, fileId, createdAt)
      : await removeEbook(db, ebookDir, bookId, fileId, createdAt);
  const { kept, inLibrary, coverPath } = deleteUnreferencedBook(db, bookId);
  if (coverPath) await deleteCoverFiles(paths, coverPath);
  return { removed, bookKept: kept, bookInLibrary: inLibrary };
}
