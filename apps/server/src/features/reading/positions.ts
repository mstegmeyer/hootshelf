import { and, asc, desc, eq, lt, or, type SQL, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { bookFile, readingPosition } from "../../db/schema.ts";

export type Position = {
  fileId: string;
  bookId: string;
  locator: string;
  fraction: number;
  reachedAt: number;
};

const selectPosition = (db: Pick<Db, "select">) =>
  db
    .select({
      fileId: readingPosition.fileId,
      bookId: bookFile.bookId,
      locator: readingPosition.locator,
      fraction: readingPosition.fraction,
      reachedAt: readingPosition.reachedAt,
    })
    .from(readingPosition)
    .innerJoin(bookFile, eq(bookFile.id, readingPosition.fileId));

export function listPositions(
  db: Db,
  userId: string,
  query: { cursor?: string; limit: number },
) {
  let after: SQL | undefined;
  if (query.cursor) {
    const [reachedAt, fileId] = decodeCursor(query.cursor, [
      "number",
      "string",
    ]);
    after = or(
      lt(readingPosition.reachedAt, reachedAt),
      and(
        eq(readingPosition.reachedAt, reachedAt),
        sql`${readingPosition.fileId} > ${fileId}`,
      ),
    );
  }
  const rows = selectPosition(db)
    .where(and(eq(readingPosition.userId, userId), after))
    .orderBy(desc(readingPosition.reachedAt), asc(readingPosition.fileId))
    .limit(query.limit + 1)
    .all();
  return toPage(rows, query.limit, (row) => [row.reachedAt, row.fileId]);
}

export function readPosition(db: Db, userId: string, fileId: string) {
  const position = selectPosition(db)
    .where(
      and(
        eq(readingPosition.userId, userId),
        eq(readingPosition.fileId, fileId),
      ),
    )
    .get();
  if (!position) throw new ApiError(404, "not_found", "Position not found");
  return position;
}

export function savePosition(
  db: Db,
  userId: string,
  fileId: string,
  input: { locator: string; fraction: number; reachedAt: number },
  clock: Clock,
): Position {
  const now = clock.now();
  return db.transaction((tx) => {
    const file = tx
      .select({ id: bookFile.id })
      .from(bookFile)
      .where(eq(bookFile.id, fileId))
      .get();
    if (!file) throw new ApiError(404, "not_found", "File not found");

    // A device with a wrong clock must not win against every later save.
    const reachedAt = Math.min(input.reachedAt, now);
    const own = and(
      eq(readingPosition.userId, userId),
      eq(readingPosition.fileId, fileId),
    );
    const stored = tx
      .select({ reachedAt: readingPosition.reachedAt })
      .from(readingPosition)
      .where(own)
      .get();
    if (!stored) {
      tx.insert(readingPosition)
        .values({
          userId,
          fileId,
          locator: input.locator,
          fraction: input.fraction,
          reachedAt,
        })
        .run();
    } else if (stored.reachedAt < reachedAt) {
      tx.update(readingPosition)
        .set({
          locator: input.locator,
          fraction: input.fraction,
          reachedAt,
        })
        .where(own)
        .run();
    }
    return selectPosition(tx).where(own).get() as Position;
  });
}
