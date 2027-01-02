import { fold } from "@hootshelf/core";
import { and, asc, count, eq, lt, ne, notExists, or } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import { countRows, type Db, type DbOrTx } from "../../db/client.ts";
import { book, series } from "../../db/schema.ts";

const notFound = () => new ApiError(404, "not_found", "Series not found");

/** Every series with the number of books in it, ordered by folded name. */
export function listSeries(db: Db) {
  return db
    .select({
      id: series.id,
      name: series.name,
      bookCount: count(book.id),
      createdAt: series.createdAt,
    })
    .from(series)
    .leftJoin(book, eq(book.seriesId, series.id))
    .groupBy(series.id)
    .orderBy(asc(series.foldedName), asc(series.id))
    .all();
}

function getSeries(db: Db, id: string) {
  const found = db
    .select({
      id: series.id,
      name: series.name,
      bookCount: count(book.id),
      createdAt: series.createdAt,
    })
    .from(series)
    .leftJoin(book, eq(book.seriesId, series.id))
    .where(eq(series.id, id))
    .groupBy(series.id)
    .get();
  if (!found) throw notFound();
  return found;
}

/** Names that differ only in case or accents are the same series. */
function assertNameFree(db: Pick<DbOrTx, "select">, name: string, id?: string) {
  const folded = fold(name);
  const taken = db
    .select({ id: series.id })
    .from(series)
    .where(
      and(eq(series.foldedName, folded), id ? ne(series.id, id) : undefined),
    )
    .get();
  if (taken) {
    throw new ApiError(409, "series_exists", "A series with this name exists");
  }
}

export function assertSeriesExists(
  db: Pick<DbOrTx, "select">,
  id: string | null | undefined,
) {
  if (!id) return;
  const found = db
    .select({ id: series.id })
    .from(series)
    .where(eq(series.id, id))
    .get();
  if (!found) throw new ApiError(400, "bad_request", "Unknown series");
}

/** Finds a series by its folded name or creates it in the same transaction. */
export function findOrCreateSeries(
  db: Pick<DbOrTx, "select" | "insert">,
  name: string,
  clock?: Clock,
): string {
  const folded = fold(name);
  const existing = db
    .select({ id: series.id })
    .from(series)
    .where(eq(series.foldedName, folded))
    .get();
  if (existing) return existing.id;
  return db
    .insert(series)
    .values({
      name,
      foldedName: folded,
      ...(clock ? { createdAt: clock.now() } : {}),
    })
    .returning({ id: series.id })
    .get().id;
}

export function createSeries(db: Db, clock: Clock, name: string) {
  assertNameFree(db, name);
  const created = db
    .insert(series)
    .values({
      name,
      foldedName: fold(name),
      createdAt: clock.now(),
    })
    .returning()
    .get();
  return {
    id: created.id,
    name: created.name,
    bookCount: 0,
    createdAt: created.createdAt,
  };
}

export function renameSeries(db: Db, id: string, name: string) {
  const existing = db
    .select({ id: series.id })
    .from(series)
    .where(eq(series.id, id))
    .get();
  if (!existing) throw notFound();
  assertNameFree(db, name, id);
  db.update(series)
    .set({ name, foldedName: fold(name) })
    .where(eq(series.id, id))
    .run();
  return getSeries(db, id);
}

/**
 * How long a series without books is kept for an older app, which makes the
 * series first and puts the book into it with a second request.
 */
const keptEmpty = 60 * 60 * 1000;

/**
 * Call it in the transaction that takes a book out of a series or deletes a
 * book: removes `leftId`, the series the book was in, if that was its last
 * one, and every other series without books that is not new.
 */
export function removeEmptySeries(
  db: Pick<DbOrTx, "select" | "delete">,
  clock: Clock,
  leftId: string | null,
) {
  db.delete(series)
    .where(
      and(
        notExists(
          db
            .select({ id: book.id })
            .from(book)
            .where(eq(book.seriesId, series.id)),
        ),
        or(
          leftId ? eq(series.id, leftId) : undefined,
          lt(series.createdAt, clock.now() - keptEmpty),
        ),
      ),
    )
    .run();
}

export const bookIdsIn = (db: Db, seriesId: string) =>
  db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.seriesId, seriesId))
    .all()
    .map((found) => found.id);

/** Refuses with 409 `series_not_empty` while any book belongs to the series. */
export function deleteSeries(db: Db, id: string) {
  const existing = db
    .select({ id: series.id })
    .from(series)
    .where(eq(series.id, id))
    .get();
  if (!existing) throw notFound();
  if (countRows(db, book, eq(book.seriesId, id)) > 0) {
    throw new ApiError(
      409,
      "series_not_empty",
      "The series still contains books",
    );
  }
  db.delete(series).where(eq(series.id, id)).run();
}
