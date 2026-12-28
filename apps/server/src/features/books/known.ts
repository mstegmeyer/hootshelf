import { ownedBook } from "@hootshelf/queries";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { book, loan, reading } from "../../db/schema.ts";
import { librarySource, searchCondition } from "./library.ts";
import { createMatcher, describeMatches, type Wanted } from "./matches.ts";

const maxKnown = 20;

/**
 * The books a search for `q` finds among those the user may know of: the
 * household's, the ones borrowed now and the ones the user has a reading of.
 */
function findByText(db: Db, userId: string, q: string) {
  const borrowedNow = db
    .select({ id: loan.id })
    .from(loan)
    .where(
      and(
        eq(loan.bookId, book.id),
        eq(loan.direction, "borrowed"),
        isNull(loan.endedOn),
      ),
    );
  const myReading = db
    .select({ id: reading.id })
    .from(reading)
    .where(and(eq(reading.bookId, book.id), eq(reading.userId, userId)));
  const rows = db
    .select({ id: book.id })
    .from(book)
    .where(
      and(
        searchCondition(q),
        or(ownedBook(librarySource), exists(borrowedNow), exists(myReading)),
      ),
    )
    .orderBy(
      desc(sql`${ownedBook(librarySource)}`),
      asc(book.foldedTitle),
      asc(book.id),
    )
    .limit(maxKnown)
    .all();
  return describeMatches(
    db,
    userId,
    new Map(rows.map((row) => [row.id, "text" as const])),
  );
}

export function findKnown(
  db: Db,
  userId: string,
  wanted: { q: string } | Wanted,
) {
  const matches =
    "q" in wanted
      ? findByText(db, userId, wanted.q)
      : createMatcher(db, userId)(wanted).slice(0, maxKnown);
  const owned = new Set(
    db
      .select({ id: book.id })
      .from(book)
      .where(
        and(
          inArray(
            book.id,
            matches.map((match) => match.book.id),
          ),
          ownedBook(librarySource),
        ),
      )
      .all()
      .map((row) => row.id),
  );
  return matches.map(({ reason, ...match }) => ({
    ...match,
    match: reason,
    inLibrary: owned.has(match.book.id),
  }));
}
