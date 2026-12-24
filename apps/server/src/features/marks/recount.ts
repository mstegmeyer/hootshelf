import { join } from "node:path";
import { parseEpubPlace } from "@hootshelf/core";
import { and, eq, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { bookFile, mark } from "../../db/schema.ts";
import { countEpubPlaces } from "../books/epub-files.ts";
import { inTurn } from "../files/turns.ts";

const isUncounted = and(
  eq(mark.format, "epub"),
  eq(mark.found, true),
  sql`json_extract(${mark.locator}, '$.locations.byText') is not 1`,
);

/**
 * Counts by the text the bookmarks and highlights in e-books that an older app
 * counted by its screen, so that they show the page the readers show there; of
 * all books, or of one.
 */
export async function recountMarks(db: Db, paths: Paths, bookId?: string) {
  const books = db
    .selectDistinct({ id: mark.bookId })
    .from(mark)
    .where(and(isUncounted, bookId ? eq(mark.bookId, bookId) : undefined))
    .all();
  for (const { id } of books) {
    try {
      await inTurn(id, () => recountBook(db, paths, id));
    } catch (error) {
      // The server is shutting down: the next start goes over them again.
      if (error instanceof ApiError && error.status === 503) throw error;
      console.warn(`Bookmarks of book ${id} not counted again: ${error}`);
    }
  }
}

async function recountBook(db: Db, paths: Paths, bookId: string) {
  const marks = db
    .select({ id: mark.id, locator: mark.locator, path: bookFile.path })
    .from(mark)
    .innerJoin(bookFile, eq(bookFile.id, mark.fileId))
    .where(
      and(
        isUncounted,
        eq(mark.bookId, bookId),
        eq(bookFile.isProtected, false),
      ),
    )
    .all()
    .flatMap((stored) => {
      const place = parseEpubPlace(stored.locator);
      return place ? [{ ...stored, place }] : [];
    });
  const path = marks[0]?.path;
  if (path === undefined) return;
  const counted = await countEpubPlaces(
    join(paths.ebookDir, path),
    marks.map(({ place }) => place),
  );
  db.transaction((tx) => {
    marks.forEach(({ id, locator }, index) => {
      const place = counted[index];
      if (!place) return;
      tx.update(mark)
        .set({ locator: JSON.stringify(place) })
        .where(and(eq(mark.id, id), eq(mark.locator, locator)))
        .run();
    });
  });
}
