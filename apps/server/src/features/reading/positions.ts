import {
  and,
  asc,
  desc,
  eq,
  gt,
  lt,
  max,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Clock } from "../../clock.ts";
import { countRows, type Db } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import { bookFile, readingPosition } from "../../db/schema.ts";

export type Position = {
  fileId: string;
  bookId: string;
  locator: string;
  fraction: number;
  reachedAt: number;
  revision: number;
};

const selectPosition = (db: Pick<Db, "select">) =>
  db
    .select({
      fileId: readingPosition.fileId,
      bookId: bookFile.bookId,
      locator: readingPosition.locator,
      fraction: readingPosition.fraction,
      reachedAt: readingPosition.reachedAt,
      revision: readingPosition.revision,
    })
    .from(readingPosition)
    .innerJoin(bookFile, eq(bookFile.id, readingPosition.fileId));

/**
 * The person's positions, newest `reachedAt` first. With `since`, only those
 * whose revision is higher, oldest change first: a position that changes
 * while the pages are fetched moves to the end instead of past the cursor.
 */
export function listPositions(
  db: Db,
  userId: string,
  query: { cursor?: string; limit: number; since?: number },
  clock: Clock,
) {
  const now = { serverTime: clock.now(), revision: lastRevision(db) };
  const own = eq(readingPosition.userId, userId);
  if (query.since !== undefined) {
    const from = query.cursor
      ? decodeCursor(query.cursor, ["number"])[0]
      : query.since;
    const rows = selectPosition(db)
      .where(and(own, gt(readingPosition.revision, from)))
      .orderBy(asc(readingPosition.revision))
      .limit(query.limit + 1)
      .all();
    return {
      ...toPage(rows, query.limit, (row) => [row.revision]),
      total: countRows(
        db,
        readingPosition,
        and(own, gt(readingPosition.revision, query.since)),
      ),
      ...now,
    };
  }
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
    .where(and(own, after))
    .orderBy(desc(readingPosition.reachedAt), asc(readingPosition.fileId))
    .limit(query.limit + 1)
    .all();
  return {
    ...toPage(rows, query.limit, (row) => [row.reachedAt, row.fileId]),
    total: countRows(db, readingPosition, own),
    ...now,
  };
}

const revisionKey = "reading_position_revision";

/**
 * The revision given last. The counter is kept apart from the rows, so that it
 * never goes back when the position with the highest one goes with its file.
 */
function lastRevision(tx: Pick<Db, "select" | "insert">) {
  const stored = getMeta(tx, revisionKey);
  return stored === undefined
    ? (tx
        .select({ n: max(readingPosition.revision) })
        .from(readingPosition)
        .get()?.n ?? 0)
    : Number(stored);
}

function nextRevision(tx: Pick<Db, "select" | "insert">) {
  const next = lastRevision(tx) + 1;
  setMeta(tx, revisionKey, String(next));
  return next;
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
          revision: nextRevision(tx),
        })
        .run();
    } else if (stored.reachedAt < reachedAt) {
      tx.update(readingPosition)
        .set({
          locator: input.locator,
          fraction: input.fraction,
          reachedAt,
          revision: nextRevision(tx),
        })
        .where(own)
        .run();
    }
    return selectPosition(tx).where(own).get() as Position;
  });
}
