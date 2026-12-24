import { join } from "node:path";
import { parseEpubPlace, sameRecording } from "@hootshelf/core";
import { and, eq } from "drizzle-orm";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { bookFile, mark } from "../../db/schema.ts";
import { findEpubPlaces } from "../books/epub-files.ts";
import { fileOf } from "./service.ts";

type Format = typeof mark.$inferSelect.format;

/**
 * Brings the bookmarks of a book to the file it has now: after one was stored,
 * whether it replaced another or follows a deleted one. An EPUB's are looked up
 * by their text, a PDF's keep their page, an audiobook's their time when the
 * recording is as long as before. Never fails the upload.
 */
export async function relocateMarks(
  db: Db,
  paths: Paths,
  bookId: string,
  format: Format,
) {
  try {
    const marks = db
      .select()
      .from(mark)
      .where(and(eq(mark.bookId, bookId), eq(mark.format, format)))
      .all();
    const file = fileOf(db, bookId, format);
    if (marks.length === 0 || !file) return;

    let places: (string | null)[] | null = null;
    if (format === "epub") {
      const { path, isProtected } = db
        .select({ path: bookFile.path, isProtected: bookFile.isProtected })
        .from(bookFile)
        .where(eq(bookFile.id, file.id))
        .get() as { path: string; isProtected: boolean };
      const before = marks.map((m) => parseEpubPlace(m.locator));
      const readable = before.flatMap((place, index) =>
        place
          ? [{ ...place, isHighlight: marks[index]?.kind === "highlight" }]
          : [],
      );
      const found = isProtected
        ? []
        : await findEpubPlaces(join(paths.ebookDir, path), readable);
      let next = 0;
      places = before.map((place) => {
        const at = place && found[next++];
        return at ? JSON.stringify(at) : null;
      });
    }

    db.transaction((tx) => {
      marks.forEach((stored, index) => {
        const place = places?.[index];
        tx.update(mark)
          .set({
            fileId: file.id,
            found:
              format === "epub"
                ? place != null
                : format === "pdf" ||
                  sameRecording(stored.duration, file.duration),
            ...(place && { locator: place }),
          })
          .where(eq(mark.id, stored.id))
          .run();
      });
    });
  } catch (error) {
    console.warn(`Bookmarks of book ${bookId} not moved: ${error}`);
  }
}
