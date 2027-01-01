import {
  bookThickness,
  isCertainMatch,
  matchesToChoose,
} from "@hootshelf/core";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getBook } from "../../data/library.ts";
import {
  contact,
  type LocalDb,
  loan,
  reading,
  type ToAddDestination,
} from "../../data/schema.ts";
import { bookIdForIsbn } from "../../data/to-add.ts";
import type { BookMatch, Candidate } from "../books/add-book-flow.ts";

// What the scanner's pile does with a book, apart from its screen.

export type PileEntry = {
  seq: number;
  isbn13: string;
  destination: ToAddDestination;
  candidate: Candidate | null;
  /** The household's book the person says it is; null: another one. */
  chosen?: string | null;
};

/**
 * The household's book that a found one is: undefined where only the person can
 * tell and has not, null where it is a book of its own.
 */
export function editionOf(
  candidate: Candidate,
  chosen: string | null | undefined,
) {
  const choices = matchesToChoose(candidate.matches);
  const certain = choices.filter((match) =>
    isCertainMatch(candidate.title, match),
  );
  const asks =
    choices.length > 0 && (certain.length !== 1 || choices.length > 1);
  const id =
    chosen !== undefined ? chosen : asks ? undefined : certain[0]?.book.id;
  const match =
    id === undefined && asks
      ? undefined
      : (choices.find(({ book }) => book.id === id) ?? null);
  return { match, choices };
}

/** How often the household has the book, as far as its destination cares. */
export const holdings = (
  match: BookMatch | null,
  { kind }: ToAddDestination,
) =>
  match
    ? match.copies.length +
      match.files.length +
      (match.borrowed ? 1 : 0) +
      (kind === "reading-list" && match.reading?.status === "want" ? 1 : 0)
    : 0;

export const isYours = (
  match: BookMatch | null,
  destination: ToAddDestination,
) => holdings(match, destination) > (destination.had ?? 0);

/** Whether an entry leaves the pile without anybody saying so. */
export const dropsByItself = (
  match: BookMatch | null,
  destination: ToAddDestination,
) => destination.pile === true && isYours(match, destination);

const goesTo = (destination: ToAddDestination) => {
  if (destination.kind === "reading-list") return destination.kind;
  if (destination.kind === "library") return destination.locationId ?? "";
  const { contact, dueOn } = destination;
  const who = "id" in contact ? contact.id : contact.name;
  return `${destination.kind} ${who} ${dueOn ?? ""}`;
};

/**
 * Where all of these go; null where they differ, undefined when there are none.
 */
export function commonDestination(all: ToAddDestination[]) {
  const [first] = all;
  if (!first) return undefined;
  const same = all.every(
    (each) => each.kind === first.kind && goesTo(each) === goesTo(first),
  );
  if (!same) return null;
  const { had: _had, pile: _pile, ...destination } = first;
  return destination as ToAddDestination;
}

/** The book of the phone's copy with this ISBN, as a lookup would name it. */
export function localMatch(
  db: LocalDb,
  userId: string,
  isbn13: string,
): BookMatch | null {
  const id = bookIdForIsbn(db, isbn13);
  const book = id ? getBook(db, id, userId) : null;
  if (!book) return null;
  const borrowed = db
    .select({
      id: loan.id,
      contactName: contact.name,
      startedOn: loan.startedOn,
    })
    .from(loan)
    .innerJoin(contact, eq(contact.id, loan.contactId))
    .where(
      and(
        eq(loan.bookId, book.id),
        eq(loan.direction, "borrowed"),
        isNull(loan.endedOn),
      ),
    )
    .get();
  const read = db
    .select({ id: reading.id, status: reading.status })
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, book.id)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .get();
  const { title, authors, isbns, coverUrl, thumbnailUrl } = book;
  return {
    book: { id: book.id, title, authors, isbns, coverUrl, thumbnailUrl },
    reason: "isbn",
    copies: book.copies,
    files: book.files.map(({ id, format }) => ({ id, format })),
    borrowed: borrowed ?? null,
    reading: read ?? null,
  };
}

/** What reading a barcode leads to; `isbn13` is null for one of no book. */
export function scanOutcome(
  isbn13: string | null,
  pile: { isbn13: string }[],
  owned: BookMatch | null,
  destination: ToAddDestination,
) {
  if (!isbn13) return "notIsbn";
  if (pile.some((entry) => entry.isbn13 === isbn13)) return "onPile";
  return isYours(owned, destination) ? "owned" : "add";
}

/** The words of the button that empties the pile, and what they name. */
export function buttonWords({
  destination,
  count,
  failed,
  reachable,
  person,
}: {
  /** Null where the entries go to different places. */
  destination: ToAddDestination | null;
  count: number;
  /** Of these, how many a run could not add. */
  failed: number;
  reachable: boolean;
  person: string | null;
}): [
  "keep" | "retry" | "add" | "put" | "wish" | "borrowed" | "borrowedNobody",
  { person?: string },
] {
  if (!reachable) return ["keep", {}];
  if (failed >= count) return ["retry", {}];
  if (!destination) return ["add", {}];
  if (destination.kind === "reading-list") return ["wish", {}];
  if (destination.kind === "library") return ["put", {}];
  return person ? ["borrowed", { person }] : ["borrowedNobody", {}];
}

const shifts = [0, 9, -7, 5, -10, 4];
const unknownPages = 320;

/** A lying spine: thicker with more pages, and never quite in line. */
export function spineShape(pageCount: number | null, index: number) {
  const pages =
    bookThickness({
      format: "print",
      pageCount,
      duration: null,
    }) ?? unknownPages;
  return {
    width: Math.min(282, 212 + (pages % 7) * 10),
    height: Math.max(20, Math.min(32, Math.round(pages / 15))),
    shift: shifts[index % shifts.length] as number,
  };
}

const spineLine = 18;
const listShare = 0.5;

/** How high the spines stand in the pile's sheet, which is as high as they are. */
export function pileListHeight(
  spines: { height: number; lines: number }[],
  fontScale: number,
  windowHeight: number,
) {
  const gaps = Math.max(0, spines.length - 1);
  const height = spines.reduce(
    (sum, spine) =>
      sum + Math.max(spine.height, spine.lines * spineLine * fontScale),
    gaps,
  );
  return Math.min(height, windowHeight * listShare);
}
