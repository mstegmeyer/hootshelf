import { rm, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { audioChapter, audioTrack, bookFile } from "../../db/schema.ts";
import { removeAudiobook } from "../audiobooks/store.ts";
import { deleteCoverFiles } from "../books/covers.ts";
import { deleteUnreferencedBook } from "../books/service.ts";
import { type FileFormat, fileUrl, findFile } from "./common.ts";

export { fileUrl };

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

/** A track of an audiobook with the folder its file is in. */
export function findTrack(db: Db, fileId: string, position: number) {
  const found = db
    .select({ track: audioTrack, folder: bookFile.path })
    .from(audioTrack)
    .innerJoin(bookFile, eq(bookFile.id, audioTrack.fileId))
    .where(
      and(eq(audioTrack.fileId, fileId), eq(audioTrack.position, position)),
    )
    .get();
  if (!found) throw new ApiError(404, "not_found", "The track does not exist");
  return found;
}

async function removeEmptyFolder(ebookDir: string, path: string) {
  const folder = dirname(join(ebookDir, path));
  if (folder === ebookDir) return;
  await rmdir(folder).catch(() => {});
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
