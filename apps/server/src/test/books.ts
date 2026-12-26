import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Clock, systemClock } from "../clock.ts";
import type { Db } from "../db/client.ts";
import { audioTrack, bookFile, user } from "../db/schema.ts";
import { type BookInput, createBook } from "../features/books/service.ts";

/**
 * A book with no first ownership, which `POST /books` refuses: for tests that
 * give it a file or a loan straight in the database.
 */
export function bareBook(db: Db, input: BookInput, clock: Clock = systemClock) {
  const admin = db.select({ id: user.id }).from(user).get();
  if (!admin) throw new Error("Set up the admin first");
  return createBook(db, admin.id, input, clock);
}

/** A file whose content tells the place it was written to. */
function writeAt(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, path);
}

const fileRow = (bookId: string, format: "epub" | "audio", path: string) => ({
  bookId,
  format,
  path,
  size: 1,
  sha256: path,
  uploadSha256: path,
});

/** An e-book's row with its file at `path` below `ebookDir`. */
export function addEbook(
  db: Db,
  ebookDir: string,
  bookId: string,
  path: string,
) {
  writeAt(join(ebookDir, path));
  db.insert(bookFile)
    .values(fileRow(bookId, "epub", path))
    .run();
}

/**
 * An audiobook's rows with its files below `audiobookDir`: the tracks `names`
 * in the folder `path`, or without them the single file `path`.
 */
export function addAudiobook(
  db: Db,
  audiobookDir: string,
  bookId: string,
  path: string,
  names?: string[],
) {
  const { id } = db
    .insert(bookFile)
    .values(fileRow(bookId, "audio", path))
    .returning()
    .get();
  const tracks = names?.map((name) => `${path}/${name}`) ?? [path];
  tracks.forEach((track, position) => {
    writeAt(join(audiobookDir, track));
    db.insert(audioTrack)
      .values({
        fileId: id,
        position,
        path: track,
        size: 1,
        duration: 1,
        sha256: track,
        title: `Part ${position + 1}`,
      })
      .run();
  });
}
