import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, lstat, mkdir, readdir, rename, rm, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, eq, ne, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import { importFolder, type Paths, uploadsFolder } from "../../config.ts";
import { type Db, sqliteErrorCode } from "../../db/client.ts";
import { audioChapter, audioTrack, book, bookFile } from "../../db/schema.ts";
import { saveCover } from "../books/covers.ts";
import {
  assertFormatFree,
  findFile,
  safeName,
  unknownAuthorFolder,
} from "../files/common.ts";
import { assertNotInLibrary, type Staged, stagedCover } from "./staged.ts";

const reservedTopLevel = [importFolder, uploadsFolder];
const replacedPrefix = ".replaced-";

const fsErrorCode = (error: unknown) =>
  error && typeof error === "object" && "code" in error
    ? (error as { code?: unknown }).code
    : undefined;

/** Verifies every entry in `from` was copied to `to` with matching type and size. */
async function verifyCopy(from: string, to: string): Promise<void> {
  const src = await lstat(from);
  const dst = await lstat(to);
  if (src.isDirectory()) {
    if (!dst.isDirectory()) {
      throw new Error(`Copy verification failed: ${to} is not a directory`);
    }
    for (const name of await readdir(from)) {
      await verifyCopy(join(from, name), join(to, name));
    }
    return;
  }
  if (src.isSymbolicLink()) {
    if (!dst.isSymbolicLink()) {
      throw new Error(`Copy verification failed: ${to} is not a symlink`);
    }
    return;
  }
  if (!dst.isFile() || dst.size !== src.size) {
    throw new Error(
      `Copy verification failed: ${to} size ${dst.size} != ${src.size}`,
    );
  }
}

/**
 * Moves a file or directory from `from` to `to`. Tries an atomic `rename`
 * first and falls back to recursive copy, verification and removal on `EXDEV`
 * so staging or a bind-mounted `_import` works across filesystems.
 */
export async function movePath(
  from: string,
  to: string,
  renameImpl: typeof rename = rename,
): Promise<void> {
  try {
    await renameImpl(from, to);
    return;
  } catch (error) {
    if (fsErrorCode(error) !== "EXDEV") throw error;
  }
  try {
    await cp(from, to, { recursive: true, force: false, errorOnExist: true });
    await verifyCopy(from, to);
  } catch (error) {
    await rm(to, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  await rm(from, { recursive: true, force: true });
}

/** Removes leftover `.replaced-*` directories left behind by a crash. */
export async function removeOrphanedReplaced(
  paths: Pick<Paths, "audiobookDir">,
) {
  const names = await readdir(paths.audiobookDir).catch(() => [] as string[]);
  for (const name of names) {
    if (!name.startsWith(replacedPrefix)) continue;
    await rm(join(paths.audiobookDir, name), { recursive: true, force: true });
  }
}

/**
 * `<Sort as>/<title>`, with " (2)", " (3)" … when another audiobook has the
 * name already, compared without case. The server's own folders are never
 * free as an author folder.
 */
function freeFolder(
  db: Db,
  audiobookDir: string,
  target: { title: string; sortKey: string },
  file?: { id: string; path: string },
) {
  let author = target.sortKey ? safeName(target.sortKey) : unknownAuthorFolder;
  if (reservedTopLevel.includes(author.toLowerCase())) author += " (2)";
  const base = safeName(target.title);
  for (let n = 1; ; n++) {
    const path = `${author}/${base}${n > 1 ? ` (${n})` : ""}`;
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
    if (!takenByRow && !existsSync(join(audiobookDir, path))) return path;
  }
}

/** Keeps the folder tidy: an author folder goes with its last audiobook. */
async function removeEmptyAuthorFolder(audiobookDir: string, path: string) {
  const folder = dirname(join(audiobookDir, path));
  if (folder === audiobookDir) return;
  await rmdir(folder).catch(() => {});
}

function findBook(db: Db, bookId: string) {
  const found = db
    .select({
      title: book.title,
      sortKey: book.sortKey,
      coverPath: book.coverPath,
    })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!found) throw new ApiError(404, "not_found", "Book not found");
  return found;
}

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

  // The replaced folder steps aside first, so a new one may take its name.
  const aside =
    existing && existsSync(join(audiobookDir, existing.path))
      ? join(audiobookDir, `${replacedPrefix}${randomUUID()}`)
      : null;
  if (aside && existing) {
    await movePath(join(audiobookDir, existing.path), aside);
  }

  const path = freeFolder(db, audiobookDir, target, existing);
  let moveBack: (() => Promise<void>) | undefined;
  try {
    moveBack = await moveIn(audiobookDir, staged, path);
    const { layout } = staged;
    db.transaction((tx) => {
      assertFormatFree(tx, bookId, "audio", replace);
      assertNotInLibrary(
        tx,
        layout.tracks.map((track) => track.sha256),
        existing?.id,
      );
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
            .values({ ...track, fileId, position })
            .run();
        });
        layout.chapters.forEach((chapter, position) => {
          tx.insert(audioChapter)
            .values({ ...chapter, fileId, position })
            .run();
        });
        // Tracks whose length cannot be read add up to none, not to zero.
        tx.update(book)
          .set({ duration: layout.duration || null })
          .where(eq(book.id, bookId))
          .run();
      } catch (error) {
        const code = sqliteErrorCode(error);
        if (code === "SQLITE_CONSTRAINT_UNIQUE") {
          assertFormatFree(tx, bookId, "audio", replace);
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
    await moveBack?.().catch(() => {});
    if (aside && existing) {
      await movePath(aside, join(audiobookDir, existing.path)).catch(() => {});
    }
    await removeEmptyAuthorFolder(audiobookDir, path);
    throw error;
  }

  if (aside && existing) {
    await rm(aside, { recursive: true, force: true });
    if (existing.path !== path) {
      await removeEmptyAuthorFolder(audiobookDir, existing.path);
    }
  }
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
  const path = freeFolder(db, audiobookDir, findBook(db, bookId), file);
  if (path === file.path) return;
  await mkdir(dirname(join(audiobookDir, path)), { recursive: true });
  await movePath(join(audiobookDir, file.path), join(audiobookDir, path));
  db.update(bookFile).set({ path }).where(eq(bookFile.id, file.id)).run();
  await removeEmptyAuthorFolder(audiobookDir, file.path);
}

/** Deletes the folder with everything in it, then the rows. */
export async function removeAudiobook(
  db: Db,
  audiobookDir: string,
  bookId: string,
  fileId: string,
) {
  const file = findFile(db, bookId, fileId);
  await rm(join(audiobookDir, file.path), { recursive: true, force: true });
  await removeEmptyAuthorFolder(audiobookDir, file.path);
  db.delete(bookFile).where(eq(bookFile.id, file.id)).run();
}

/** The folder or any of its tracks is gone. */
export function audiobookMissing(
  audiobookDir: string,
  file: { path: string },
  tracks: { path: string }[],
) {
  const folder = join(audiobookDir, file.path);
  return (
    !existsSync(folder) ||
    tracks.some((track) => !existsSync(join(folder, track.path)))
  );
}
