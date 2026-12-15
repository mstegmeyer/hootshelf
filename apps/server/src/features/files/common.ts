import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { and, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import {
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
