import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import {
  audioTrack,
  bookFile,
  type ebookFormats,
  type fileFormats,
} from "../../db/schema.ts";

export type FileFormat = (typeof ebookFormats)[number];
export type AnyFileFormat = (typeof fileFormats)[number];

/** Where an e-book's bytes are served; an audiobook has none, only tracks. */
export const fileUrl = (file: { id: string; format: string }) =>
  file.format === "audio" ? null : `/api/v1/files/${file.id}`;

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

// Characters Windows, macOS or Linux do not allow in names, and controls.
// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is removed
const forbidden = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;
const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
const maxNameLength = 100;
export const unknownAuthorFolder = "Unknown author";

/** A file or folder name that every common file system accepts. */
export function safeName(text: string) {
  let name = text
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(forbidden, "_")
    .trim();
  name = [...name].slice(0, maxNameLength).join("");
  // No hidden files, and Windows drops trailing dots and spaces.
  name = name.replace(/^[.\s]+|[.\s]+$/g, "");
  if (reserved.test(name)) name = `${name}_`;
  return name || "_";
}

/**
 * `<Sort as>/<title><extension>`, with " (2)", " (3)" … when another stored
 * file or folder has the name already, compared without case for
 * case-insensitive file systems. Names in `reservedFolders` are never free
 * as an author folder.
 */
export function freePath(
  db: Db,
  root: string,
  target: { title: string; sortAs: string },
  options: {
    extension?: string;
    reservedFolders?: readonly string[];
    current?: { id: string; path: string };
  } = {},
) {
  const { extension = "", reservedFolders = [], current } = options;
  let author = target.sortAs ? safeName(target.sortAs) : unknownAuthorFolder;
  if (reservedFolders.includes(author.toLowerCase())) author += " (2)";
  const base = safeName(target.title);
  for (let n = 1; ; n++) {
    const path = `${author}/${base}${n > 1 ? ` (${n})` : ""}${extension}`;
    if (current && path.toLowerCase() === current.path.toLowerCase()) {
      return path;
    }
    const takenByRow = db
      .select({ id: bookFile.id })
      .from(bookFile)
      .where(
        and(
          sql`${bookFile.path} = ${path} collate nocase`,
          current ? ne(bookFile.id, current.id) : undefined,
        ),
      )
      .get();
    if (!takenByRow && !existsSync(join(root, path))) return path;
  }
}

/** Removes the folder that held `path` when nothing else is left in it. */
export async function removeEmptyParent(root: string, path: string) {
  const folder = dirname(join(root, path));
  if (folder === root) return;
  await rmdir(folder).catch(() => {});
}
