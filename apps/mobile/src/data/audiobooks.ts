import { and, asc, eq } from "drizzle-orm";
import { audioChapter, audioTrack, bookFile, type LocalDb } from "./schema.ts";

export function extensionOf(path: string) {
  const dot = path.lastIndexOf(".");
  return dot < 0 ? "" : path.slice(dot + 1).toLowerCase();
}

/** The audiobook of a book from the local copy; `null` when it has none. */
export function audiobookOf(db: LocalDb, bookId: string) {
  const file = db
    .select({ id: bookFile.id })
    .from(bookFile)
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, "audio")))
    .get();
  return file ? getAudiobook(db, file.id) : null;
}

/** An audiobook's tracks and chapters from the local copy, as `GET /files/{fileId}/tracks` lists them (without the track addresses); `size` is the file's, `ext` the track's file name extension. */
export function getAudiobook(db: LocalDb, fileId: string) {
  const file = db.select().from(bookFile).where(eq(bookFile.id, fileId)).get();
  if (file?.format !== "audio") return null;
  const tracks = db
    .select()
    .from(audioTrack)
    .where(eq(audioTrack.fileId, fileId))
    .orderBy(asc(audioTrack.position))
    .all()
    .map((track) => ({
      position: track.position,
      title: track.title,
      duration: track.duration,
      size: track.size,
      sha256: track.sha256,
      ext: extensionOf(track.path),
    }));
  const chapters = db
    .select()
    .from(audioChapter)
    .where(eq(audioChapter.fileId, fileId))
    .orderBy(asc(audioChapter.position))
    .all()
    .map(({ position, title, start }) => ({ position, title, start }));
  return {
    fileId,
    bookId: file.bookId,
    duration: tracks.reduce((sum, track) => sum + track.duration, 0),
    size: file.size,
    sha256: file.sha256,
    tracks,
    chapters,
  };
}
