import { and, asc, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import { audioChapter, audioTrack, bookFile } from "../../db/schema.ts";

/** Where an e-book's bytes are served; an audiobook has none, only tracks. */
export const fileUrl = (file: { id: string; format: string }) =>
  file.format === "audio" ? null : `/api/v1/files/${file.id}`;

export const trackUrl = (fileId: string, position: number) =>
  `/api/v1/files/${fileId}/tracks/${position}`;

export function findFileById(db: Db, fileId: string) {
  const file = db.select().from(bookFile).where(eq(bookFile.id, fileId)).get();
  if (!file) throw new ApiError(404, "not_found", "File not found");
  return file;
}

const noAudiobook = () =>
  new ApiError(404, "not_found", "The audiobook does not exist");

/** The tracks and chapters of an audiobook. */
export function audiobookDetail(db: Db, fileId: string) {
  const file = db.select().from(bookFile).where(eq(bookFile.id, fileId)).get();
  if (file?.format !== "audio") throw noAudiobook();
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
