import { createHash } from "node:crypto";
import {
  parseAudioPlace,
  parseEpubPlace,
  sameRecording,
} from "@hootshelf/core";
import { and, asc, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import {
  audioTrack,
  book,
  bookFile,
  type fileFormats,
  mark,
} from "../../db/schema.ts";

type Format = (typeof fileFormats)[number];

export type MarkInput = {
  bookId: string;
  format: Format;
  locator: string;
  fileId?: string | null;
  time?: number | null;
  duration?: number | null;
  note?: string | null;
  found?: boolean;
};

const fields = {
  id: mark.id,
  bookId: mark.bookId,
  fileId: mark.fileId,
  format: mark.format,
  locator: mark.locator,
  time: mark.time,
  duration: mark.duration,
  note: mark.note,
  found: mark.found,
  createdAt: mark.createdAt,
  updatedAt: mark.updatedAt,
};

/** The person's bookmarks, oldest first; with `bookId`, those in that book. */
export const listMarks = (db: Db, userId: string, bookId?: string) =>
  db
    .select(fields)
    .from(mark)
    .where(
      and(
        eq(mark.userId, userId),
        bookId === undefined ? undefined : eq(mark.bookId, bookId),
      ),
    )
    .orderBy(asc(mark.createdAt), asc(mark.id))
    .all();

/**
 * All the person's bookmarks, or `null` when `known` is the hash of just these:
 * a device that has them need not take them again.
 */
export function allMarks(db: Db, userId: string, known?: string) {
  const items = listMarks(db, userId);
  const hash = createHash("sha256").update(JSON.stringify(items)).digest("hex");
  return { hash, items: hash === known ? null : items };
}

/** The book's file of the format, and how long it plays when it is an audiobook. */
export function fileOf(db: Pick<Db, "select">, bookId: string, format: Format) {
  const file = db
    .select({ id: bookFile.id, createdAt: bookFile.createdAt })
    .from(bookFile)
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, format)))
    .get();
  if (!file) return undefined;
  const duration =
    format === "audio"
      ? db
          .select({ duration: audioTrack.duration })
          .from(audioTrack)
          .where(eq(audioTrack.fileId, file.id))
          .all()
          .reduce((sum, track) => sum + track.duration, 0)
      : null;
  return { ...file, duration };
}

/**
 * Keeps a bookmark under the client's id. Sent again, only its note changes:
 * the place may have moved since with the book's file.
 */
export function saveMark(db: Db, userId: string, id: string, input: MarkInput) {
  return db.transaction((tx) => {
    const stored = tx
      .select({ userId: mark.userId })
      .from(mark)
      .where(eq(mark.id, id))
      .get();
    if (stored && stored.userId !== userId) {
      throw new ApiError(404, "not_found", "Bookmark not found");
    }
    const note = input.note?.trim() || null;
    if (stored) {
      if (input.note !== undefined) {
        tx.update(mark).set({ note }).where(eq(mark.id, id)).run();
      }
    } else {
      const found = tx
        .select({ id: book.id })
        .from(book)
        .where(eq(book.id, input.bookId))
        .get();
      if (!found) throw new ApiError(404, "not_found", "Book not found");
      const file = fileOf(tx, input.bookId, input.format);
      tx.insert(mark)
        .values({
          id,
          userId,
          bookId: input.bookId,
          fileId: file?.id ?? null,
          format: input.format,
          locator: input.locator,
          time: input.time ?? null,
          duration: input.duration ?? null,
          note,
          found:
            (input.found ?? true) &&
            // Set offline, in a recording that has been replaced since.
            !(
              input.format === "audio" &&
              file &&
              !sameRecording(input.duration ?? null, file.duration)
            ),
        })
        .run();
    }
    return tx
      .select(fields)
      .from(mark)
      .where(eq(mark.id, id))
      .get() as ReturnType<typeof listMarks>[number];
  });
}

export function deleteMark(db: Db, userId: string, id: string) {
  db.delete(mark)
    .where(and(eq(mark.id, id), eq(mark.userId, userId)))
    .run();
}

/** Whether the locator is an EPUB's, a PDF's or an audiobook's, as `format` says. */
export function isPlace(format: Format, locator: string) {
  if (format === "epub") return parseEpubPlace(locator) !== null;
  if (format === "pdf") return /^\d{1,9}$/.test(locator);
  return parseAudioPlace(locator) !== null;
}
