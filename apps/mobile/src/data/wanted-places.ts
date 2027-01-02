import { groupBy } from "@hootshelf/queries";
import { and, asc, desc, eq, isNull, ne } from "drizzle-orm";
import {
  bookFile,
  contact,
  copy,
  download,
  type LocalDb,
  loan,
  location,
  reading,
} from "./schema.ts";

/** Where somebody finds a book they want to read. */
export type WantedPlace =
  | { kind: "shelf"; name: string }
  /** A file on this phone. */
  | { kind: "here" }
  | { kind: "borrowed"; name: string }
  /** A copy that has no place. */
  | { kind: "home" }
  /** A file that the server has. */
  | { kind: "file"; format: "ebook" | "audiobook" }
  | { kind: "lent"; name: string }
  | { kind: "outside" };

/**
 * Where each book is that the user wants to read, by the book's id: of several
 * ways to get at one, the first of `WantedPlace`.
 */
export function wantedPlaces(
  db: LocalDb,
  userId: string,
): Map<string, WantedPlace> {
  const wanted = and(eq(reading.userId, userId), eq(reading.status, "want"));
  const books = db
    .select({ bookId: reading.bookId })
    .from(reading)
    .where(wanted)
    .all();
  const copies = db
    .select({
      bookId: copy.bookId,
      place: location.name,
      lentTo: contact.name,
    })
    .from(reading)
    .innerJoin(copy, eq(copy.bookId, reading.bookId))
    .leftJoin(location, eq(location.id, copy.locationId))
    .leftJoin(loan, and(eq(loan.copyId, copy.id), isNull(loan.endedOn)))
    .leftJoin(contact, eq(contact.id, loan.contactId))
    .where(wanted)
    .orderBy(asc(copy.createdAt), asc(copy.id))
    .all();
  const files = db
    .select({
      bookId: bookFile.bookId,
      format: bookFile.format,
      downloaded: download.fileId,
    })
    .from(reading)
    .innerJoin(bookFile, eq(bookFile.bookId, reading.bookId))
    .leftJoin(
      download,
      and(eq(download.fileId, bookFile.id), ne(download.how, "declined")),
    )
    .where(wanted)
    .all();
  const borrowed = db
    .select({ bookId: loan.bookId, name: contact.name })
    .from(reading)
    .innerJoin(loan, eq(loan.bookId, reading.bookId))
    .innerJoin(contact, eq(contact.id, loan.contactId))
    .where(and(wanted, eq(loan.direction, "borrowed"), isNull(loan.endedOn)))
    .orderBy(desc(loan.startedOn), asc(loan.id))
    .all();

  const copiesOf = groupBy(copies, ({ bookId }) => bookId);
  const filesOf = groupBy(files, ({ bookId }) => bookId);
  const borrowedOf = groupBy(borrowed, ({ bookId }) => bookId);
  const placeOf = (bookId: string): WantedPlace => {
    const own = copiesOf.get(bookId) ?? [];
    const atHome = own.filter(({ lentTo }) => lentTo === null);
    const shelf = atHome.find(({ place }) => place !== null)?.place;
    if (shelf) return { kind: "shelf", name: shelf };
    const held = filesOf.get(bookId) ?? [];
    if (held.some(({ downloaded }) => downloaded !== null)) {
      return { kind: "here" };
    }
    const lender = borrowedOf.get(bookId)?.[0];
    if (lender) return { kind: "borrowed", name: lender.name };
    if (atHome.length > 0) return { kind: "home" };
    if (held.length > 0) {
      const onlyAudio = held.every(({ format }) => format === "audio");
      return { kind: "file", format: onlyAudio ? "audiobook" : "ebook" };
    }
    const borrower = own[0]?.lentTo;
    return borrower ? { kind: "lent", name: borrower } : { kind: "outside" };
  };
  return new Map(books.map(({ bookId }) => [bookId, placeOf(bookId)]));
}
