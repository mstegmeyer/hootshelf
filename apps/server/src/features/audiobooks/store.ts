import { existsSync } from "node:fs";
import { mkdir, rm, rmdir } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { throwConstraintConflict } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import { importFolder, type Paths, uploadsFolder } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { audioChapter, audioTrack, book, bookFile } from "../../db/schema.ts";
import { saveCover } from "../books/covers.ts";
import { findBook } from "../books/find.ts";
import { assertNotBeyondEnd } from "../books/length-check.ts";
import {
  assertFormatFree,
  assertNotInLibrary,
  findFile,
  freePath,
  removeEmptyParents,
} from "../files/common.ts";
import { movePath } from "../files/move.ts";
import {
  audiobookAside,
  clearPending,
  createSwapper,
  recordPending,
} from "../files/replacements.ts";
import { relocateMarks } from "../marks/relocate.ts";
import { type Staged, stagedCover } from "./staged.ts";

const reservedTopLevel = [importFolder, uploadsFolder];

const audioFileOf = (db: Db, bookId: string) =>
  db
    .select()
    .from(bookFile)
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, "audio")))
    .get();

/** Moves what was staged to `path`; returns how to put it back. */
async function moveIn(audiobookDir: string, staged: Staged, path: string) {
  const destination = join(audiobookDir, path);
  await mkdir(dirname(destination), { recursive: true });
  if (!staged.single) {
    await movePath(staged.root, destination);
    return () => movePath(destination, staged.root);
  }
  const name = staged.name;
  await mkdir(destination);
  await movePath(join(staged.root, name), join(destination, name));
  return async () => {
    await movePath(join(destination, name), join(staged.root, name));
    await rmdir(destination);
  };
}

/**
 * Puts a staged audiobook into the audiobook folder as the book's audiobook,
 * replacing the book's current one when `replace` is set (its row, and so its
 * id and what refers to it, stays). The book's length becomes the audiobook's.
 */
export async function storeAudiobook(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  bookId: string,
  staged: Staged,
  replace = false,
) {
  const { audiobookDir } = paths;
  assertFormatFree(db, bookId, "audio", replace);
  const target = findBook(db, bookId);
  const existing = audioFileOf(db, bookId);
  const cover = target.coverPath
    ? null
    : await stagedCover(staged).catch(() => null);

  const path = freePath(db, audiobookDir, target, {
    reservedFolders: reservedTopLevel,
    current: existing,
  });
  // The replaced folder steps aside first, so a new one may take its name.
  const current =
    existing && existsSync(join(audiobookDir, existing.path))
      ? existing.path
      : null;
  const aside = current ? { path: audiobookAside(), from: current } : null;
  // Recorded first: a stop before the commit is undone at the next start.
  const pending = recordPending(db, {
    root: "audiobook",
    fileId: existing?.id ?? null,
    target: path,
    origin: {
      path: relative(audiobookDir, staged.root),
      ...(staged.single ? { file: staged.name } : {}),
    },
    aside,
  });

  const swap = createSwapper({
    root: audiobookDir,
    path,
    aside,
    place: () => moveIn(audiobookDir, staged, path),
  });
  try {
    await swap.run();
    const { layout } = staged;
    db.transaction((tx) => {
      assertFormatFree(tx, bookId, "audio", replace);
      assertNotInLibrary(
        tx,
        "audio",
        layout.tracks.map((track) => track.sha256),
        existing?.id,
      );
      // Tracks whose length cannot be read add up to none, not to zero.
      const duration = layout.duration || null;
      assertNotBeyondEnd(tx, bookId, duration);
      const fields = {
        path,
        size: layout.size,
        sha256: layout.sha256,
        uploadSha256: layout.sha256,
        isProtected: false,
        createdAt: clock.now(),
        createdBy: userId,
      };
      try {
        let fileId: string;
        if (existing) {
          fileId = existing.id;
          tx.update(bookFile).set(fields).where(eq(bookFile.id, fileId)).run();
          tx.delete(audioTrack).where(eq(audioTrack.fileId, fileId)).run();
          tx.delete(audioChapter).where(eq(audioChapter.fileId, fileId)).run();
        } else {
          fileId = tx
            .insert(bookFile)
            .values({ ...fields, bookId, format: "audio" })
            .returning({ id: bookFile.id })
            .get().id;
        }
        layout.tracks.forEach((track, position) => {
          tx.insert(audioTrack)
            .values({
              ...track,
              path: `${path}/${track.path}`,
              fileId,
              position,
            })
            .run();
        });
        layout.chapters.forEach((chapter, position) => {
          tx.insert(audioChapter)
            .values({ ...chapter, fileId, position })
            .run();
        });
        tx.update(book).set({ duration }).where(eq(book.id, bookId)).run();
        clearPending(tx, pending);
      } catch (error) {
        throwConstraintConflict(error, {
          unique: "A conflicting file was added concurrently",
          foreignKey: "The book changed concurrently",
          afterUnique: () => assertFormatFree(tx, bookId, "audio", replace),
        });
      }
    });
  } catch (error) {
    // Kept when the files could not be put back, for the next start to.
    if (await swap.undo()) clearPending(db, pending);
    throw error;
  }

  await swap.finish();
  await relocateMarks(db, paths, bookId, "audio");
  if (cover) {
    try {
      await saveCover(db, paths, bookId, cover);
    } catch (error) {
      console.warn(
        `Cover of the audiobook for book ${bookId} not stored: ${error}`,
      );
    }
  }
}

/** Moves the audiobook's folder when the title or "Sort as" changed. A missing folder stays. */
export async function moveAudiobook(
  db: Db,
  audiobookDir: string,
  bookId: string,
) {
  const file = audioFileOf(db, bookId);
  if (!file || !existsSync(join(audiobookDir, file.path))) return;
  const path = freePath(db, audiobookDir, findBook(db, bookId), {
    reservedFolders: reservedTopLevel,
    current: file,
  });
  if (path === file.path) return;
  // The moved folder is the aside: a stop before the commit moves it back.
  const pending = recordPending(db, {
    root: "audiobook",
    fileId: file.id,
    target: null,
    aside: { path, from: file.path },
  });
  try {
    await mkdir(dirname(join(audiobookDir, path)), { recursive: true });
    await movePath(join(audiobookDir, file.path), join(audiobookDir, path));
  } catch (error) {
    clearPending(db, pending);
    await removeEmptyParents(audiobookDir, path);
    throw error;
  }
  db.transaction((tx) => {
    tx.update(bookFile).set({ path }).where(eq(bookFile.id, file.id)).run();
    // In SQL, so that both lengths count characters alike.
    tx.update(audioTrack)
      .set({
        path: sql`${path} || substr(${audioTrack.path}, length(${file.path}) + 1)`,
      })
      .where(eq(audioTrack.fileId, file.id))
      .run();
    clearPending(tx, pending);
  });
  await removeEmptyParents(audiobookDir, file.path);
}

/**
 * Deletes the folder with everything in it, then the rows. With `createdAt`,
 * an audiobook that was replaced since then stays. Whether it was deleted.
 */
export async function removeAudiobook(
  db: Db,
  audiobookDir: string,
  bookId: string,
  fileId: string,
  createdAt?: number,
) {
  const file = findFile(db, bookId, fileId);
  if (createdAt !== undefined && file.createdAt !== createdAt) return false;
  await rm(join(audiobookDir, file.path), { recursive: true, force: true });
  await removeEmptyParents(audiobookDir, file.path);
  db.delete(bookFile).where(eq(bookFile.id, file.id)).run();
  return true;
}

/** Any of the tracks' files is gone. */
export function audiobookMissing(
  audiobookDir: string,
  tracks: { path: string }[],
) {
  return tracks.some((track) => !existsSync(join(audiobookDir, track.path)));
}
