import {
  areSameButForBrackets,
  fold,
  guessSortKey,
  mayBeSameBook,
  plainText,
  withoutBrackets,
} from "@hootshelf/core";
import { copyDetails } from "@hootshelf/queries";
import {
  and,
  asc,
  between,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  or,
} from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import {
  book,
  bookFile,
  bookIdentifier,
  contact,
  loan,
  reading,
} from "../../db/schema.ts";
import { coverUrls } from "./covers.ts";
import { librarySource } from "./library.ts";

/** What a lookup found, as compared with the books the library has. */
export type Wanted = {
  isbns: string[];
  title: string;
  subtitle?: string | null;
  authors: string[];
};

type Named = Pick<Wanted, "title" | "subtitle" | "authors">;

export type MatchReason = "isbn" | "title_author";

/** The words of a name in any order: "Kennedy, Elle" is Elle Kennedy. */
const comparableName = (name = "") =>
  plainText(name).split(" ").sort().join(" ");

const sameFirstAuthor = (a: Named, b: Named) =>
  comparableName(a.authors[0]) === comparableName(b.authors[0]);

/**
 * What only the same book has in common, e.g. other editions of it: title and
 * first author, ignoring case, accents, punctuation, spacing and the order of
 * the author's names. Null without a title.
 */
export const titleAndAuthorKey = ({ title, authors }: Named) => {
  const plain = plainText(title);
  return plain ? `${plain}\n${comparableName(authors[0])}` : null;
};

/** Whether two books are the same book by `titleAndAuthorKey`. */
export const sameTitleAndAuthor = (a: Named, b: Named) => {
  const key = titleAndAuthorKey(a);
  return key !== null && key === titleAndAuthorKey(b);
};

const sameButForBrackets = (a: Named, b: Named) =>
  areSameButForBrackets(a.title, b.title) && sameFirstAuthor(a, b);

/** Whether the subtitle is the end of the title already: "Emma: A Novel". */
export const holdsSubtitle = (title: string, subtitle: string) =>
  plainText(title).endsWith(` ${plainText(subtitle)}`);

const fullTitle = ({ title, subtitle }: Named) =>
  !subtitle || holdsSubtitle(title, subtitle) ? title : `${title} ${subtitle}`;

/** Whether one book has the subtitle in its title that the other has beside it. */
const sameWithSubtitle = (a: Named, b: Named) =>
  sameTitleAndAuthor(
    { ...a, title: fullTitle(a) },
    { ...b, title: fullTitle(b) },
  );

/**
 * The wanted book's ISBNs, except those that a book of the library has whose
 * title and authors both differ: in a file, such an ISBN is most likely wrong,
 * and no two books of the library can have the same one.
 */
export function ownIsbns(db: Db, wanted: Wanted) {
  const others = db
    .select({
      isbn13: bookIdentifier.isbn13,
      title: book.title,
      authors: book.authors,
    })
    .from(bookIdentifier)
    .innerJoin(book, eq(book.id, bookIdentifier.bookId))
    .where(inArray(bookIdentifier.isbn13, wanted.isbns))
    .all()
    .filter((other) => !mayBeSameBook(wanted, other))
    .map(({ isbn13 }) => isbn13);
  return wanted.isbns.filter((isbn) => !others.includes(isbn));
}

/**
 * Finds the books of the library a lookup's results may be: the book that has
 * one of their ISBNs, then the books with the same title and first author, last
 * those whose title differs in brackets at its end or has the subtitle in it
 * (see `isCertainMatch`). A match tells what the household has of the book and the user's reading of
 * it, so that a client can choose between adding to it and adding a new book.
 * Queries indexed folded title / sort key columns instead of scanning every book.
 */
export function createMatcher(db: Db, userId: string) {
  const byTitle = (wanted: Wanted) => {
    if (plainText(wanted.title).length === 0) return [];
    const foldedTitle = fold(wanted.title);
    const bareTitle = fold(withoutBrackets(wanted.title));
    const foldedSortKey = fold(guessSortKey(wanted.authors));
    const candidates = db
      .select({
        id: book.id,
        title: book.title,
        subtitle: book.subtitle,
        authors: book.authors,
      })
      .from(book)
      .where(
        or(
          inArray(book.foldedTitle, [foldedTitle, bareTitle]),
          // The title with brackets after it, as a range that the index serves.
          between(book.foldedTitle, `${bareTitle} (`, `${bareTitle} [\uffff`),
          // The title with a subtitle after it.
          between(book.foldedTitle, `${bareTitle}: `, `${bareTitle}: \uffff`),
          eq(book.foldedSortKey, foldedSortKey),
        ),
      )
      .orderBy(asc(book.createdAt), asc(book.id))
      .all();
    return [sameTitleAndAuthor, sameButForBrackets, sameWithSubtitle].flatMap(
      (isSame) => candidates.filter((b) => isSame(b, wanted)).map((b) => b.id),
    );
  };

  return (wanted: Wanted) => {
    const byIsbn =
      wanted.isbns.length > 0
        ? db
            .selectDistinct({ bookId: bookIdentifier.bookId })
            .from(bookIdentifier)
            .where(inArray(bookIdentifier.isbn13, wanted.isbns))
            .all()
            .map((row) => row.bookId)
        : [];
    const found = new Map<string, MatchReason>(
      byIsbn.map((id) => [id, "isbn"]),
    );
    for (const id of byTitle(wanted)) {
      if (!found.has(id)) found.set(id, "title_author");
    }
    return describeMatches(db, userId, found);
  };
}

/**
 * The library's books by their `titleAndAuthorKey`, the oldest of several, or
 * only those made after `since`. For comparing many at once: `createMatcher`
 * reads all books of an author each time.
 */
export function booksByTitleAndAuthor(db: Db, since = 0) {
  const ids = new Map<string, string>();
  const books = db
    .select({ id: book.id, title: book.title, authors: book.authors })
    .from(book)
    .where(gt(book.createdAt, since))
    .orderBy(asc(book.createdAt), asc(book.id))
    .all();
  for (const { id, title, authors } of books) {
    const key = titleAndAuthorKey({ title, authors });
    if (key !== null && !ids.has(key)) ids.set(key, id);
  }
  return ids;
}

/** What the household has of each of the `found` books, in their order. */
export function describeMatches<Reason extends string>(
  db: Db,
  userId: string,
  found: Map<string, Reason>,
) {
  const ids = [...found.keys()];
  if (ids.length === 0) return [];
  const books = db
    .select({
      id: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(book)
    .where(inArray(book.id, ids))
    .all();
  const identifiers = db
    .select({ bookId: bookIdentifier.bookId, isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .where(inArray(bookIdentifier.bookId, ids))
    .orderBy(asc(bookIdentifier.isbn13))
    .all();
  const files = db
    .select({
      bookId: bookFile.bookId,
      id: bookFile.id,
      format: bookFile.format,
    })
    .from(bookFile)
    .where(inArray(bookFile.bookId, ids))
    .orderBy(asc(bookFile.format))
    .all();
  const borrowed = db
    .select({
      bookId: loan.bookId,
      id: loan.id,
      contactName: contact.name,
      startedOn: loan.startedOn,
    })
    .from(loan)
    .innerJoin(contact, eq(contact.id, loan.contactId))
    .where(
      and(
        inArray(loan.bookId, ids),
        eq(loan.direction, "borrowed"),
        isNull(loan.endedOn),
      ),
    )
    .orderBy(desc(loan.startedOn), desc(loan.id))
    .all();
  const readings = db
    .select({ bookId: reading.bookId, id: reading.id, status: reading.status })
    .from(reading)
    .where(and(eq(reading.userId, userId), inArray(reading.bookId, ids)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all();
  const copies = copyDetails(db, librarySource, ids);

  return ids.flatMap((id) => {
    const b = books.find((row) => row.id === id);
    const reason = found.get(id);
    if (!b || !reason) return [];
    const loanOf = borrowed.find((row) => row.bookId === id);
    const current = readings.find((row) => row.bookId === id);
    return [
      {
        book: {
          id,
          title: b.title,
          authors: b.authors,
          isbns: identifiers
            .filter((row) => row.bookId === id)
            .map((row) => row.isbn13),
          ...coverUrls(id, b.coverPath, b.coverTone),
        },
        reason,
        copies: copies.get(id) ?? [],
        files: files
          .filter((row) => row.bookId === id)
          .map((row) => ({ id: row.id, format: row.format })),
        borrowed: loanOf
          ? {
              id: loanOf.id,
              contactName: loanOf.contactName,
              startedOn: loanOf.startedOn,
            }
          : null,
        reading: current ? { id: current.id, status: current.status } : null,
      },
    ];
  });
}

export type Match = ReturnType<ReturnType<typeof createMatcher>>[number];
