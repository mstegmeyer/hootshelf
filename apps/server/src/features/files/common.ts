import { createHash } from "node:crypto";
import { createReadStream, lstatSync, readdirSync, rmdirSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { ApiError, fsErrorCode } from "../../api/errors.ts";
import { importFolder, uploadsFolder } from "../../config.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import {
  audioTrack,
  bookFile,
  type ebookFormats,
  type fileFormats,
} from "../../db/schema.ts";
import { heldNames } from "./turns.ts";

export type FileFormat = (typeof ebookFormats)[number];
export type AnyFileFormat = (typeof fileFormats)[number];

/** What a removal expects of the file, which otherwise stays. */
export type Expected = {
  /** It was not replaced since. */
  createdAt?: number;
  /** Nothing of it is on the disk. */
  missing?: boolean;
};

/** The SHA-256 and size of a file, read as a stream. */
export async function hashFile(path: string) {
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
    size += (chunk as Buffer).length;
  }
  return { sha256: hash.digest("hex"), size };
}

/** Refuses a second file of the same format unless it is to replace the first. */
export function assertFormatFree(
  db: Pick<DbOrTx, "select">,
  bookId: string,
  format: AnyFileFormat,
  replace = false,
) {
  if (replace) return;
  const taken = db
    .select({ id: bookFile.id })
    .from(bookFile)
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, format)))
    .get();
  if (taken) {
    throw new ApiError(
      409,
      "format_exists",
      format === "audio"
        ? "The book already has an audiobook"
        : `The book already has a ${format.toUpperCase()} file`,
      {
        bookId,
      },
    );
  }
}

/**
 * The book that has an e-book or audio track with one of these hashes,
 * apart from `exceptFileId`'s own; undefined when none has.
 */
export function bookWithFile(
  db: Pick<DbOrTx, "select">,
  kind: "ebook" | "audio",
  hashes: string[],
  exceptFileId?: string,
) {
  if (hashes.length === 0) return undefined;
  const existing =
    kind === "ebook"
      ? db
          .select({ bookId: bookFile.bookId })
          .from(bookFile)
          .where(
            and(
              or(
                inArray(bookFile.sha256, hashes),
                inArray(bookFile.uploadSha256, hashes),
              ),
              exceptFileId ? ne(bookFile.id, exceptFileId) : undefined,
            ),
          )
          .get()
      : db
          .select({ bookId: bookFile.bookId })
          .from(audioTrack)
          .innerJoin(bookFile, eq(bookFile.id, audioTrack.fileId))
          .where(
            and(
              inArray(audioTrack.sha256, hashes),
              exceptFileId ? ne(audioTrack.fileId, exceptFileId) : undefined,
            ),
          )
          .get();
  return existing?.bookId;
}

/**
 * 409 `duplicate_file` when an e-book or audio track with any of these
 * hashes is already in the library, apart from `exceptFileId`'s own.
 */
export function assertNotInLibrary(
  db: Pick<DbOrTx, "select">,
  kind: "ebook" | "audio",
  hashes: string[],
  exceptFileId?: string,
) {
  const bookId = bookWithFile(db, kind, hashes, exceptFileId);
  if (bookId) {
    throw new ApiError(
      409,
      "duplicate_file",
      "This file is already in the library",
      { bookId },
    );
  }
}

export function findFile(db: Db, bookId: string, fileId: string) {
  const file = db
    .select()
    .from(bookFile)
    .where(and(eq(bookFile.id, fileId), eq(bookFile.bookId, bookId)))
    .get();
  if (!file) throw new ApiError(404, "not_found", "File not found");
  return file;
}

/** A path as a disk sees it that ignores case and how an accent is written. */
export const caseless = (path: string) => path.normalize("NFC").toLowerCase();

/** Whether `path` is `folder` or lies in it, both `caseless`. */
export const isWithin = (path: string, folder: string) =>
  path === folder || path.startsWith(`${folder}/`);

/** What has the name `path`: a link itself, not what it points to. */
function entryAt(path: string) {
  try {
    return lstatSync(path, { bigint: true, throwIfNoEntry: false });
  } catch (error) {
    // The path leads through a file.
    if (fsErrorCode(error) === "ENOTDIR") return undefined;
    throw error;
  }
}

/** Unlike `existsSync`, finds a link that leads nowhere and fails when the disk does. */
export const isOnDisk = (path: string) => entryAt(path) !== undefined;

/** Whether two names are of one file, as on a disk that ignores case. */
export function isSameEntry(a: string, b: string) {
  const [one, other] = [entryAt(a), entryAt(b)];
  // Some network disks number no files.
  if (!one?.ino) return false;
  return one.dev === other?.dev && one.ino === other.ino;
}

const systemFile =
  /(^|\/)(\.DS_Store|\._[^/]*|Thumbs\.db|desktop\.ini|@eaDir\/.*)$/i;

/** What is left of a copy to another disk that failed, see `movePath`. */
const partialCopy = /(^|\/)\.moving-[0-9a-f-]{36}(\/.*)?$/;

/** A file that is nobody's: a system put it there, or a failed copy left it. */
export const isSystemFile = (path: string) =>
  systemFile.test(path) || partialCopy.test(path);

/** What is in the folder `root` but our own folders, or null if it cannot be read. */
function contentOf(root: string) {
  try {
    return readdirSync(root).filter(
      (name) =>
        name !== importFolder &&
        name !== uploadsFolder &&
        // A system's folder, such as `@eaDir`, is one by what is in it.
        !isSystemFile(name) &&
        !isSystemFile(`${name}/`),
    );
  } catch {
    return null;
  }
}

/**
 * Refuses to take a file for deleted while all of `root` is away: a network
 * disk that is not mounted leaves no folder or an empty one, although the
 * catalogue has other files in it.
 */
export function assertFolderThere(
  db: Db,
  root: string,
  file: Pick<typeof bookFile.$inferSelect, "id" | "format">,
) {
  const content = contentOf(root);
  if (content && content.length > 0) return;
  const other = db
    .select({ id: bookFile.id })
    .from(bookFile)
    .where(
      and(
        ne(bookFile.id, file.id),
        (file.format === "audio" ? eq : ne)(bookFile.format, "audio"),
      ),
    )
    .get();
  if (content && !other) return;
  throw new ApiError(
    503,
    "folder_unavailable",
    "The folder with the files cannot be reached",
  );
}

/**
 * Every file below `folder` but those a system puts there, hidden ones and
 * links too, which are not followed. Fails when a folder cannot be read, as
 * a file that is overlooked could be deleted with its folder.
 */
export async function allFilesIn(
  folder: string,
  prefix = "",
): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(join(folder, prefix), {
    withFileTypes: true,
  })) {
    const path = prefix + entry.name;
    const isFolder = entry.isDirectory();
    if (isSystemFile(isFolder ? `${path}/` : path)) continue;
    if (isFolder) found.push(...(await allFilesIn(folder, `${path}/`)));
    else found.push(path);
  }
  return found;
}

/** Whether the path leads through the folder, by whatever letters its disk takes for the same. */
function leadsThrough(root: string, path: string, folder: string) {
  const depth = folder.split("/").length;
  const above = path.split("/").slice(0, depth).join("/");
  if (above === folder) return true;
  return (
    caseless(above) === caseless(folder) &&
    isSameEntry(join(root, above), join(root, folder))
  );
}

/** Whether the folder is gone, as it held nothing but system files. */
export async function removeIfEmpty(root: string, folder: string) {
  // A change holds its names before it makes their folders, so with nothing
  // between this look and what follows, no folder goes that waits for a file,
  // and no copy that is under way.
  const isAwaited = () =>
    heldNames(root).some((name) => leadsThrough(root, name, folder));
  try {
    const entries = await readdir(join(root, folder), { withFileTypes: true });
    if (isAwaited()) return false;
    const found = entries.map((entry) => ({
      path: join(root, folder, entry.name),
      isFolder: entry.isDirectory(),
      // A system's folder, such as `@eaDir`, is one by what is in it.
      isSystem: isSystemFile(
        entry.isDirectory() ? `${entry.name}/` : entry.name,
      ),
    }));
    if (!found.every((entry) => entry.isSystem)) return false;
    for (const { path, isFolder } of found) {
      await rm(path, { recursive: isFolder, force: true });
    }
    if (isAwaited()) return false;
    // Refused when a file arrived in the meantime.
    rmdirSync(join(root, folder));
    return true;
  } catch (error) {
    // Removed in the meantime, so the folder above may be empty now.
    return fsErrorCode(error) === "ENOENT";
  }
}

/** Removes the folders above `path` that are left empty, but never `root`. */
export async function removeEmptyParents(root: string, path: string) {
  for (let folder = dirname(path); folder !== "."; folder = dirname(folder)) {
    if (!(await removeIfEmpty(root, folder))) return;
  }
}

/** Removes `folder` and those in it, as far as only system files are left. */
export async function removeEmptyFolders(root: string, folder: string) {
  const entries = await readdir(join(root, folder), {
    withFileTypes: true,
  }).catch(() => []);
  for (const entry of entries) {
    if (entry.isDirectory()) {
      await removeEmptyFolders(root, `${folder}/${entry.name}`);
    }
  }
  await removeIfEmpty(root, folder);
}
