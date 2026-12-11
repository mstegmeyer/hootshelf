// The Reading screens' answers from the local copy, equal to what the
// /reading endpoints answer for the same data, with every list at once. The
// rules mirror apps/server/src/features/reading/service.ts; the parity tests
// in reading.test.ts compare the two.

import {
  and,
  asc,
  desc,
  eq,
  isNull,
  like,
  not,
  type SQL,
  sql,
} from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { coverUrls } from "./library.ts";
import {
  book,
  bookFile,
  contact,
  copy,
  type LocalDb,
  loan,
  member,
  reading,
  readingProgress,
} from "./schema.ts";

type ReadingApi = ReturnType<typeof createApi>["reading"];
export type CurrentReading = InferResponseType<
  ReadingApi["current"]["$get"],
  200
>;
export type ReadingList = Omit<
  InferResponseType<ReadingApi["want"]["$get"], 200>,
  "nextCursor"
>;
export type ReadingItem = ReadingList["items"][number];
export type MyReading = InferResponseType<
  ReadingApi["books"][":bookId"]["$get"],
  200
>;
export type HouseholdReading = InferResponseType<
  ReadingApi["books"][":bookId"]["household"]["$get"],
  200
>;

// These are correlated with the reading row, which only works in selects that
// join another table: in the fields of a select from one table Drizzle leaves
// out the table names.
const lastPage = sql<
  number | null
>`(select ${readingProgress.page} from ${readingProgress} where ${readingProgress.readingId} = ${reading.id} order by ${readingProgress.date} desc, ${readingProgress.page} desc limit 1)`;
/** Whether the household owns the read book as a copy or an e-book file. */
export const owned = sql`(exists (select 1 from ${copy} where ${copy.bookId} = ${reading.bookId}) or exists (select 1 from ${bookFile} where ${bookFile.bookId} = ${reading.bookId}))`;
const activeBorrow = and(
  eq(loan.bookId, reading.bookId),
  eq(loan.direction, "borrowed"),
  isNull(loan.endedOn),
);
const borrowed = sql`exists (select 1 from ${loan} where ${activeBorrow})`;
const borrowedFrom = sql<
  string | null
>`(select ${contact.name} from ${loan} join ${contact} on ${contact.id} = ${loan.contactId} where ${activeBorrow} order by ${loan.startedOn} desc, ${loan.id} limit 1)`;

const listColumns = {
  id: reading.id,
  status: reading.status,
  startedOn: reading.startedOn,
  endedOn: reading.endedOn,
  page: lastPage,
  inLibrary: owned.mapWith(Boolean),
  borrowedFrom,
  bookId: book.id,
  title: book.title,
  authors: book.authors,
  pageCount: book.pageCount,
  coverPath: book.coverPath,
};

/** The user's read-throughs matching `where`, newest first by `sortBy`. */
function readingList(
  db: LocalDb,
  where: SQL | undefined,
  sortBy: typeof reading.createdAt | typeof reading.endedOn,
): ReadingList {
  const items = db
    .select(listColumns)
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(where)
    .orderBy(desc(sortBy), desc(reading.id))
    .all()
    .map(({ bookId, title, authors, pageCount, coverPath, ...rest }) => ({
      ...rest,
      book: {
        id: bookId,
        title,
        authors,
        pageCount,
        ...coverUrls(bookId, coverPath),
      },
    }));
  return { items, total: items.length };
}

/** The books the user is reading now, most recently started first. */
export function listCurrent(db: LocalDb, userId: string): CurrentReading {
  const { items } = readingList(
    db,
    and(eq(reading.userId, userId), eq(reading.status, "reading")),
    reading.createdAt,
  );
  return { items };
}

/**
 * Books the user wants to read. "Within reach" means the household owns a
 * copy or an e-book file or has borrowed the book; everything else is the
 * wishlist.
 */
export function listWanted(
  db: LocalDb,
  userId: string,
  reach: "within" | "wishlist",
) {
  const withinReach = sql`(${owned} or ${borrowed})`;
  return readingList(
    db,
    and(
      eq(reading.userId, userId),
      eq(reading.status, "want"),
      reach === "within" ? withinReach : not(withinReach),
    ),
    reading.createdAt,
  );
}

/** Finished read-throughs, of one year or without a date. */
export function listFinished(
  db: LocalDb,
  userId: string,
  year: number | "undated",
) {
  const mine = and(eq(reading.userId, userId), eq(reading.status, "read"));
  return year === "undated"
    ? readingList(db, and(mine, isNull(reading.endedOn)), reading.createdAt)
    : readingList(
        db,
        and(mine, like(reading.endedOn, `${year}-%`)),
        reading.endedOn,
      );
}

export function listAbandoned(db: LocalDb, userId: string) {
  return readingList(
    db,
    and(eq(reading.userId, userId), eq(reading.status, "abandoned")),
    reading.endedOn,
  );
}

const hasBook = (db: LocalDb, bookId: string) =>
  db.select({ id: book.id }).from(book).where(eq(book.id, bookId)).get() !==
  undefined;

/**
 * The user's reading of a book with their earlier read-throughs; null where
 * the API answers 404.
 */
export function getMyReading(
  db: LocalDb,
  userId: string,
  bookId: string,
): MyReading | null {
  if (!hasBook(db, bookId)) return null;
  const [current, ...earlier] = db
    .select({
      id: reading.id,
      status: reading.status,
      startedOn: reading.startedOn,
      endedOn: reading.endedOn,
      createdAt: reading.createdAt,
    })
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all();
  if (!current) return { current: null, earlier: [], onWishlist: false };
  const latest = db
    .select({ page: readingProgress.page })
    .from(readingProgress)
    .where(eq(readingProgress.readingId, current.id))
    .orderBy(desc(readingProgress.date), desc(readingProgress.page))
    .limit(1)
    .get();
  const onWishlist =
    current.status === "want" &&
    db
      .select({ id: reading.id })
      .from(reading)
      .where(
        and(eq(reading.id, current.id), not(sql`(${owned} or ${borrowed})`)),
      )
      .get() !== undefined;
  return {
    current: { ...current, page: latest?.page ?? null },
    earlier: earlier.map(({ createdAt: _, ...readThrough }) => readThrough),
    onWishlist,
  };
}

/**
 * The other household members' current status for a book, by name; null
 * where the API answers 404.
 */
export function householdReading(
  db: LocalDb,
  userId: string,
  bookId: string,
): HouseholdReading | null {
  if (!hasBook(db, bookId)) return null;
  const rows = db
    .select({
      userId: reading.userId,
      name: member.name,
      status: reading.status,
      startedOn: reading.startedOn,
      endedOn: reading.endedOn,
    })
    .from(reading)
    .innerJoin(member, eq(member.id, reading.userId))
    .where(eq(reading.bookId, bookId))
    .orderBy(asc(member.name), desc(reading.createdAt), desc(reading.id))
    .all();
  const seen = new Set([userId]);
  return rows
    .filter((row) => !seen.has(row.userId) && seen.add(row.userId))
    .map(({ userId: id, name, ...status }) => ({
      user: { id, name },
      ...status,
    }));
}
