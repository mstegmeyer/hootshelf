import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import { countRows, type Db, type DbOrTx } from "../../db/client.ts";
import { book, contact, copy, loan, location } from "../../db/schema.ts";
import {
  locationPaths,
  locationWithDescendants,
} from "../locations/service.ts";
import { deleteCoverFiles } from "./covers.ts";
import { bookNotFound } from "./find.ts";
import {
  assertBooksExist,
  assertLocationExists,
  type BookFormat,
  type CopyInput,
  deleteUnreferencedBook,
  unique,
} from "./service.ts";

const copyNotFound = () => new ApiError(404, "not_found", "Copy not found");

export const isActiveLend = and(
  eq(loan.direction, "lent"),
  isNull(loan.endedOn),
);

/** The books' copies as the API shows them, by book: where each is and who has it. */
export function copyDetails(db: Db, bookIds: string[]) {
  const copies = copiesWithLoans(db, bookIds);
  const paths = locationPaths(db);
  const byBook = new Map(bookIds.map((id) => [id, [] as CopyDetail[]]));
  for (const c of copies) {
    byBook.get(c.bookId)?.push({
      id: c.id,
      format: c.format,
      note: c.note,
      location: c.locationId
        ? { id: c.locationId, path: paths.get(c.locationId) ?? [] }
        : null,
      loan:
        c.contactName !== null && c.lentSince !== null
          ? { contactName: c.contactName, startedOn: c.lentSince }
          : null,
    });
  }
  return byBook;
}

type CopyDetail = {
  id: string;
  format: BookFormat | null;
  note: string | null;
  location: { id: string; path: string[] } | null;
  loan: { contactName: string; startedOn: string } | null;
};

export function copiesWithLoans(db: Db, bookIds: string[]) {
  if (bookIds.length === 0) return [];
  return db
    .select({
      id: copy.id,
      bookId: copy.bookId,
      locationId: copy.locationId,
      format: copy.format,
      note: copy.note,
      createdAt: copy.createdAt,
      contactName: contact.name,
      lentSince: loan.startedOn,
    })
    .from(copy)
    .leftJoin(loan, and(eq(loan.copyId, copy.id), isActiveLend))
    .leftJoin(contact, eq(contact.id, loan.contactId))
    .where(inArray(copy.bookId, bookIds))
    .orderBy(asc(copy.createdAt), asc(copy.id))
    .all();
}

export function addCopy(
  db: Db,
  clock: Clock,
  userId: string,
  bookId: string,
  input: CopyInput,
) {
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
    return deleteUnreferencedBook(tx, bookId);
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
    const moved = tx
      .update(copy)
      .set({ locationId: input.to })
      .where(and(inArray(copy.bookId, bookIds), from))
      .returning({ bookId: copy.bookId })
      .all();
    const movedBooks = new Set(moved.map((row) => row.bookId));
    return {
      moved: moved.length,
      skipped: bookIds.filter((id) => !movedBooks.has(id)),
    };
  });
}
