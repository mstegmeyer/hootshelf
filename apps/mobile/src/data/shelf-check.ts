// Checks of what stands in a place: the person scans the books there, and the
// scans are compared with the phone's copy. Only this phone knows a check,
// which stays open until the person finishes it.

import { groupBy } from "@hootshelf/queries";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { coverUrls } from "./library.ts";
import { listLocations, withDescendants } from "./locations.ts";
import { type Actor, moveCopies } from "./queue.ts";
import {
  book,
  bookIdentifier,
  contact,
  copy,
  type LocalDb,
  loan,
  shelfCheck,
} from "./schema.ts";
import {
  type CheckInput,
  compareShelf,
  isOpen,
  type ShelfRow,
  takeBack,
} from "./shelf-check-rules.ts";
import { listToAdd } from "./to-add.ts";
import { dataChanged } from "./version.ts";

type Check = CheckInput & { locationId: string; inside: boolean };
type Shelf = ReturnType<typeof compareWithCopy>;
export type CheckedBook = NonNullable<Shelf["rows"][number]["book"]>;
export type CheckRow = ShelfRow<CheckedBook>;

function booksFor(db: LocalDb, check: Check, scope: string[]) {
  const ids = [
    ...db
      .select({ id: copy.bookId })
      .from(copy)
      .where(
        or(
          inArray(copy.locationId, scope),
          inArray(copy.id, [...check.ticked, ...Object.keys(check.moved)]),
        ),
      )
      .all(),
    ...db
      .select({ id: bookIdentifier.bookId })
      .from(bookIdentifier)
      .where(inArray(bookIdentifier.isbn13, check.scans))
      .all(),
  ].map((row) => row.id);
  ids.push(...Object.values(check.same));

  const identifiers = groupBy(
    db
      .select()
      .from(bookIdentifier)
      .where(inArray(bookIdentifier.bookId, ids))
      .all(),
    (i) => i.bookId,
  );
  const copies = groupBy(
    db
      .select()
      .from(copy)
      .where(inArray(copy.bookId, ids))
      .orderBy(asc(copy.createdAt), asc(copy.id))
      .all(),
    (c) => c.bookId,
  );
  const openLoans = db
    .select({
      bookId: loan.bookId,
      copyId: loan.copyId,
      direction: loan.direction,
      startedOn: loan.startedOn,
      contactName: contact.name,
    })
    .from(loan)
    .innerJoin(contact, eq(contact.id, loan.contactId))
    .where(and(inArray(loan.bookId, ids), isNull(loan.endedOn)))
    .all();
  const loans = groupBy(openLoans, (l) => l.bookId);

  return db
    .select({
      id: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(book)
    .where(inArray(book.id, ids))
    .orderBy(asc(book.foldedTitle), asc(book.id))
    .all()
    .map(({ coverPath, coverTone, ...found }) => {
      const bookLoans = loans.get(found.id) ?? [];
      const borrowedFrom =
        bookLoans.find((l) => l.direction === "borrowed") ?? null;
      return {
        ...found,
        thumbnailUrl: coverUrls(found.id, coverPath, coverTone).thumbnailUrl,
        isbns: (identifiers.get(found.id) ?? []).map((i) => i.isbn13),
        copies: (copies.get(found.id) ?? []).map(({ id, locationId }) => {
          const lentTo = bookLoans.find((l) => l.copyId === id) ?? null;
          return { id, locationId, lentTo, lent: lentTo !== null };
        }),
        borrowedFrom,
        borrowed: borrowedFrom !== null,
      };
    });
}

function compareWithCopy(db: LocalDb, check: Check) {
  const places = listLocations(db);
  const scope = check.inside
    ? withDescendants(places, check.locationId)
    : [check.locationId];
  return {
    places,
    /** The place itself and those inside it, as Locations lists them. */
    scope: places.filter(({ id }) => scope.includes(id)),
    ...compareShelf({
      scope,
      check,
      books: booksFor(db, check, scope),
      toAdd: listToAdd(db).map((entry) => entry.isbn13),
    }),
  };
}

const storedCheck = (db: LocalDb, locationId: string) =>
  db
    .select()
    .from(shelfCheck)
    .where(eq(shelfCheck.locationId, locationId))
    .get();

/** Changes what is stored of a check, without telling subscribers. */
function change(
  db: LocalDb,
  locationId: string,
  next: (check: Check) => Partial<CheckInput>,
) {
  const check = storedCheck(db, locationId);
  if (!check) return;
  db.update(shelfCheck)
    .set(next(check))
    .where(eq(shelfCheck.locationId, locationId))
    .run();
}

/** What a check of the place would start with. */
export function previewCheck(db: LocalDb, locationId: string, inside: boolean) {
  const { rows, total } = compareWithCopy(db, {
    locationId,
    inside,
    scans: [],
    ticked: [],
    same: {},
    moved: {},
  });
  return { total, lent: rows.length - total };
}

export function startCheck(
  db: LocalDb,
  { locationId, inside }: { locationId: string; inside: boolean },
  startedAt: number,
) {
  db.insert(shelfCheck)
    .values({
      locationId,
      inside,
      scans: [],
      ticked: [],
      same: {},
      moved: {},
      startedAt,
    })
    .onConflictDoNothing()
    .run();
  dataChanged();
}

/** A check as it stands; null when there is none or its place was deleted. */
export function getCheck(db: LocalDb, locationId: string) {
  const check = storedCheck(db, locationId);
  if (!check) return null;
  const shelf = compareWithCopy(db, check);
  const place = shelf.scope.find(({ id }) => id === locationId);
  if (!place) return null;
  return { ...shelf, name: place.name };
}

export type OpenCheck = NonNullable<ReturnType<typeof getCheck>>;

/** The open checks, the oldest first. */
export function listChecks(db: LocalDb) {
  return db
    .select({ locationId: shelfCheck.locationId, inside: shelfCheck.inside })
    .from(shelfCheck)
    .orderBy(asc(shelfCheck.startedAt))
    .all()
    .flatMap(({ locationId, inside }) => {
      const check = getCheck(db, locationId);
      if (!check) return [];
      const { name, found, total } = check;
      return [{ locationId, name, inside, found, total }];
    });
}

/**
 * Stores a scan and returns what it found. Subscribers are not told, since
 * every open screen would read the library again between two scans: the
 * scanner tells them once when it closes.
 */
export function recordScan(
  db: LocalDb,
  actor: Actor,
  locationId: string,
  isbn13: string,
) {
  change(db, locationId, ({ scans }) => ({ scans: [...scans, isbn13] }));
  const check = getCheck(db, locationId);
  const row = check?.answer?.row;
  if (row?.group !== "here" || !row.settled) return check;
  // The person had set this copy to no location because it was not found.
  undoMoves(db, actor, locationId, [row.key]);
  return getCheck(db, locationId);
}

/** Ticks the row's book by hand, or takes back what found it. */
export function toggleRow(db: LocalDb, locationId: string, row: CheckRow) {
  const { book: rowBook, copy: rowCopy, isbn13 } = row;
  const current = getCheck(db, locationId);
  if (!current || !rowBook) return;
  const isHere = current.rows.some(
    ({ key, group }) => key === row.key && group === "here",
  );
  change(db, locationId, (check) => {
    if (isHere)
      return takeBack(check, current.rows, { key: row.key, book: rowBook });
    // A borrowed book has no copy to tick, so its scan comes back.
    return rowCopy
      ? { ticked: [...check.ticked, rowCopy.id] }
      : { scans: [...check.scans, isbn13 ?? ""] };
  });
  dataChanged();
}

/** Moves copies to a place, or to none, and keeps where each was before. */
export function moveFromCheck(
  db: LocalDb,
  actor: Actor,
  checkId: string,
  copyIds: string[],
  locationId: string | null,
) {
  const placed = db
    .select({ id: copy.id, locationId: copy.locationId })
    .from(copy)
    .where(inArray(copy.id, copyIds))
    .all();
  // Before the moves: a copy noted here that did not move yet still counts
  // as open, one moved without a note would change its group.
  change(db, checkId, ({ moved }) => ({
    moved: {
      ...Object.fromEntries(placed.map((c) => [c.id, c.locationId])),
      ...moved,
    },
  }));
  moveCopies(
    db,
    actor,
    copyIds.map((copyId) => ({ copyId, locationId })),
  );
}

/** Moves copies back to where they were before the check moved them. */
export function undoMoves(
  db: LocalDb,
  actor: Actor,
  checkId: string,
  copyIds: string[],
) {
  const moved = storedCheck(db, checkId)?.moved ?? {};
  const places = listLocations(db).map(({ id }) => id);
  moveCopies(
    db,
    actor,
    copyIds.map((copyId) => {
      const before = moved[copyId] ?? null;
      // The place may have been deleted since.
      return {
        copyId,
        locationId: before && places.includes(before) ? before : null,
      };
    }),
  );
}

/** The books a check has not found yet, and where each is recorded. */
export const unscannedBooks = (db: LocalDb, locationId: string) =>
  (getCheck(db, locationId)?.rows ?? []).flatMap((row) =>
    row.group === "missing" && isOpen(row) && row.book
      ? [{ bookId: row.book.id, locationId: row.copy?.locationId ?? null }]
      : [],
  );

/** Takes an unknown ISBN for another edition of a book in the library. */
export function takeAsSame(
  db: LocalDb,
  locationId: string,
  isbn13: string,
  bookId: string,
) {
  change(db, locationId, ({ same }) => ({
    same: { ...same, [isbn13]: bookId },
  }));
  dataChanged();
}

export function finishCheck(db: LocalDb, locationId: string) {
  db.delete(shelfCheck).where(eq(shelfCheck.locationId, locationId)).run();
  dataChanged();
}
