import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import { countRows, type Db, type DbOrTx } from "../../db/client.ts";
import { book, copy, loan, location } from "../../db/schema.ts";
import { locationWithDescendants } from "../locations/service.ts";
import { deleteCoverFiles } from "./covers.ts";
import { bookNotFound } from "./find.ts";
import {
  assertBooksExist,
  assertLocationExists,
  type CopyInput,
  deleteUnreferencedBook,
  unique,
} from "./service.ts";

const copyNotFound = () => new ApiError(404, "not_found", "Copy not found");

export function addCopy(
  db: Db,
  clock: Clock,
  userId: string,
  bookId: string,
  input: CopyInput & { id?: string },
) {
  if (input.id) {
    const existing = db
      .select({ bookId: copy.bookId })
      .from(copy)
      .where(eq(copy.id, input.id))
      .get();
    if (existing?.bookId === bookId) return;
    if (existing) {
      throw new ApiError(409, "id_taken", "The copy id is already taken");
    }
  }
  const found = db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!found) throw bookNotFound();
  assertLocationExists(db, input.locationId);
  db.insert(copy)
    .values({
      ...input,
      bookId,
      createdBy: userId,
      createdAt: clock.now(),
    })
    .run();
}

function findCopy(db: Pick<Db, "select">, bookId: string, copyId: string) {
  const found = db
    .select({ id: copy.id })
    .from(copy)
    .where(and(eq(copy.id, copyId), eq(copy.bookId, bookId)))
    .get();
  if (!found) throw copyNotFound();
}

export function updateCopy(
  db: Db,
  bookId: string,
  copyId: string,
  input: CopyInput,
) {
  findCopy(db, bookId, copyId);
  assertLocationExists(db, input.locationId);
  if (Object.values(input).some((value) => value !== undefined)) {
    db.update(copy).set(input).where(eq(copy.id, copyId)).run();
  }
}

/**
 * Removes a copy. When it was the book's last reference the book is deleted
 * too; `bookKept` tells whether it is still there, `bookInLibrary` whether it
 * still has a copy or a file.
 */
export async function removeCopy(
  db: Db,
  paths: Paths,
  clock: Clock,
  bookId: string,
  copyId: string,
) {
  const { kept, inLibrary, coverPath } = db.transaction((tx) => {
    findCopy(tx, bookId, copyId);
    if (
      countRows(tx, loan, and(eq(loan.copyId, copyId), isNull(loan.endedOn)))
    ) {
      throw new ApiError(409, "copy_lent", "The copy is lent out");
    }
    tx.delete(copy).where(eq(copy.id, copyId)).run();
    return deleteUnreferencedBook(tx, bookId, clock);
  });
  if (coverPath) await deleteCoverFiles(paths, coverPath);
  return { bookKept: kept, bookInLibrary: inLibrary };
}

function assertLocationFound(tx: DbOrTx, locationId: string) {
  const found = tx
    .select({ id: location.id })
    .from(location)
    .where(eq(location.id, locationId))
    .get();
  if (!found) throw new ApiError(404, "not_found", "Location not found");
}

/**
 * Moves the copies of several books to `to` (null: no location), lent copies
 * too, since their location is where they come back to. With `from`, only the
 * copies in that location or one inside it move. `skipped` lists the books
 * that had no such copy, such as one owned only as a file.
 */
export function moveCopies(
  db: Db,
  input: { bookIds: string[]; from?: string; to: string | null },
) {
  const bookIds = unique(input.bookIds);
  return db.transaction((tx) => {
    assertBooksExist(tx, bookIds);
    if (input.from) assertLocationFound(tx, input.from);
    if (input.to) assertLocationFound(tx, input.to);
    const from = input.from
      ? inArray(copy.locationId, locationWithDescendants(tx, input.from))
      : undefined;
    const moving = and(inArray(copy.bookId, bookIds), from);
    const found = tx
      .select({
        copyId: copy.id,
        bookId: copy.bookId,
        locationId: copy.locationId,
      })
      .from(copy)
      .where(moving)
      .all();
    tx.update(copy).set({ locationId: input.to }).where(moving).run();
    const movedBooks = new Set(found.map((row) => row.bookId));
    return {
      moved: found.length,
      skipped: bookIds.filter((id) => !movedBooks.has(id)),
      before: found
        .filter((row) => row.locationId !== input.to)
        .map(({ copyId, locationId }) => ({ copyId, locationId })),
    };
  });
}

/**
 * Takes a move back: each copy that still stands at `from` returns to its
 * former place. One that is there already counts as moved, so that an Undo
 * sent again, after its answer was lost, answers as the first one did. One
 * that moved on, is gone or whose place is gone stays.
 */
export function moveCopiesBack(
  db: Db,
  input: {
    items: { copyId: string; locationId: string | null }[];
    from: string | null;
  },
) {
  return db.transaction((tx) => {
    const places = new Set<string | null>(
      tx
        .select({ id: location.id })
        .from(location)
        .all()
        .map(({ id }) => id),
    ).add(null);
    let moved = 0;
    for (const { copyId, locationId } of input.items) {
      if (!places.has(locationId)) continue;
      moved += tx
        .update(copy)
        .set({ locationId })
        .where(
          and(
            eq(copy.id, copyId),
            or(
              sql`${copy.locationId} is ${input.from}`,
              sql`${copy.locationId} is ${locationId}`,
            ),
          ),
        )
        .run().changes;
    }
    return { moved, skipped: input.items.length - moved };
  });
}
