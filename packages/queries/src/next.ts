import {
  and,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  copiesWithLoans,
  coverUrls,
  currentReadingStatus,
  groupBy,
  hasFormat,
  hasUnlentCopy,
  type LibrarySource,
  orderBy,
  ownedBook,
  type ReadingStatus,
  sorts,
} from "./library.ts";
import { loadLocations, pathsOf } from "./locations.ts";
import type { Database } from "./tables.ts";

const maxNext = 4;

const isBorrowed = ({ book, loan }: LibrarySource) =>
  exists(
    sql`(select 1 from ${loan} where ${and(
      eq(loan.bookId, book.id),
      eq(loan.direction, "borrowed"),
      isNull(loan.endedOn),
    )})`,
  );

/** Whether the book can be read now: unlike in `ownedBook`, a lent copy does not count. */
const withinReach = (db: Database, source: LibrarySource) => {
  const { ebook, audiobook } = hasFormat(source);
  return or(hasUnlentCopy(db, source), ebook, audiobook, isBorrowed(source));
};

/**
 * The volume of the series to read after `position`: the first one the person
 * has neither read nor is reading. Undefined when that one is lent or was
 * stopped, since a later one would skip it. One of which nothing is here is
 * passed over like one nobody knows: it may be there only as the wish of
 * someone else, which must not change what this person is offered.
 */
function nextVolume(
  db: Database,
  source: LibrarySource,
  userId: string,
  seriesId: string,
  position: number,
) {
  const { book, reading } = source;
  const wasRead = exists(
    sql`(select 1 from ${reading} where ${and(
      eq(reading.userId, userId),
      eq(reading.bookId, book.id),
      eq(reading.status, "read"),
    )})`,
  );
  const books = db
    .select({
      id: book.id,
      position: book.seriesPosition,
      // Each inside another `sql`, see `getBook`.
      owned: sql`${ownedBook(source)}`.mapWith(Boolean),
      inReach: sql`${withinReach(db, source)}`.mapWith(Boolean),
      wasRead: sql`${wasRead}`.mapWith(Boolean),
      status: sql<ReadingStatus | null>`${currentReadingStatus(source, userId)}`,
    })
    .from(book)
    .where(and(eq(book.seriesId, seriesId), gt(book.seriesPosition, position)))
    .orderBy(...orderBy(source, sorts.series))
    .all();
  // Books with the same number are editions of one volume.
  const volumes = groupBy(books, (row) => String(row.position));
  const next = [...volumes.values()].find(
    (editions) =>
      editions.some(
        (row) => row.owned || row.inReach || row.status === "abandoned",
      ) && !editions.some((row) => row.wasRead || row.status === "reading"),
  );
  if (!next || next.some((row) => row.status === "abandoned")) return undefined;
  const inReach = next.filter((row) => row.inReach);
  return inReach.find((row) => row.status === "want") ?? inReach[0];
}

/**
 * What the person could read after a book, at most four: the next volume of
 * its series, then their list "Want to read" in its order, as far as the books
 * are within reach and no other edition of the book or of that volume.
 */
export function nextBooks(
  db: Database,
  source: LibrarySource,
  userId: string,
  bookId: string,
) {
  const { book, reading } = source;
  const finished = db
    .select({ seriesId: book.seriesId, position: book.seriesPosition })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  const volume =
    finished?.seriesId && finished.position !== null
      ? nextVolume(db, source, userId, finished.seriesId, finished.position)
      : undefined;
  const sameVolumes = finished?.seriesId
    ? and(
        eq(book.seriesId, finished.seriesId),
        inArray(
          book.seriesPosition,
          [finished, volume].flatMap((row) => row?.position ?? []),
        ),
      )
    : undefined;
  const wanted = db
    .select({ id: book.id })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(
      and(
        eq(reading.userId, userId),
        eq(reading.status, "want"),
        ne(book.id, bookId),
        // For a book without a series or a number the comparison is null.
        sameVolumes && sql`not coalesce(${sameVolumes}, 0)`,
        withinReach(db, source),
      ),
    )
    .orderBy(
      desc(sql`coalesce(${reading.wantOrder}, ${reading.createdAt})`),
      desc(reading.id),
    )
    .limit(volume ? maxNext - 1 : maxNext)
    .all();
  const ids = [...(volume ? [volume] : []), ...wanted].map(({ id }) => id);

  const { ebook, audiobook } = hasFormat(source);
  const rows = db
    .select({
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      position: book.seriesPosition,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
      ebook: sql`${ebook}`.mapWith(Boolean),
      audiobook: sql`${audiobook}`.mapWith(Boolean),
      borrowed: sql`${isBorrowed(source)}`.mapWith(Boolean),
    })
    .from(book)
    .where(inArray(book.id, ids))
    .all();
  const copies = copiesWithLoans(db, source, ids);
  const paths = pathsOf(loadLocations(db, source));
  return ids.flatMap((id) => {
    const row = rows.find((r) => r.bookId === id);
    if (!row) return [];
    const { coverPath, coverTone, ...rest } = row;
    const atHome = copies.find((c) => c.bookId === id && c.loanId === null);
    const isVolume = id === volume?.id;
    return {
      ...rest,
      why: isVolume ? ("series" as const) : ("want" as const),
      wanted: !isVolume || volume.status === "want",
      locationPath: atHome?.locationId
        ? (paths.get(atHome.locationId) ?? [])
        : [],
      ...coverUrls(id, coverPath, coverTone),
    };
  });
}
