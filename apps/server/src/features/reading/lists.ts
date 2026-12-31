import { shownReview } from "@hootshelf/core";
import {
  and,
  asc,
  count,
  desc,
  eq,
  isNull,
  like,
  lt,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Db } from "../../db/client.ts";
import { book, reading } from "../../db/schema.ts";
import { coverUrls } from "../books/covers.ts";
import { latestEntry } from "./share.ts";
import { audiobookOnly, borrowed, borrowedFrom, owned } from "./status.ts";
import { wantedAt } from "./want-place.ts";

/** The read book's audiobook file, if it has one (at most one per book). */
const audiobookFileId = sql<
  string | null
>`(select "book_file"."id" from "book_file" where "book_file"."book_id" = "reading"."book_id" and "book_file"."format" = 'audio')`;

/** The read book's readable (non-protected) EPUB file, if it has one (at most one per book). */
const epubFileId = sql<
  string | null
>`(select "book_file"."id" from "book_file" where "book_file"."book_id" = "reading"."book_id" and "book_file"."format" = 'epub' and "book_file"."is_protected" = 0)`;

const listColumns = {
  id: reading.id,
  status: reading.status,
  startedOn: reading.startedOn,
  endedOn: reading.endedOn,
  rating: reading.rating,
  note: reading.note,
  createdAt: reading.createdAt,
  wantedAt,
  ...latestEntry,
  inLibrary: owned.mapWith(Boolean),
  borrowedFrom: borrowedFrom(sql.raw('"reading"."book_id"')),
  bookId: book.id,
  title: book.title,
  authors: book.authors,
  pageCount: book.pageCount,
  duration: book.duration,
  coverPath: book.coverPath,
  coverTone: book.coverTone,
  audiobookFileId,
  epubFileId,
  audiobookOnly: audiobookOnly(sql.raw('"reading"."book_id"')).mapWith(Boolean),
};

const readingList = (db: Db) =>
  db
    .select(listColumns)
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId));

type ListRow = ReturnType<ReturnType<typeof readingList>["all"]>[number];

const toItem = ({
  bookId,
  title,
  authors,
  pageCount,
  duration,
  coverPath,
  coverTone,
  audiobookFileId,
  epubFileId,
  audiobookOnly,
  createdAt: _createdAt,
  wantedAt: _wantedAt,
  ...rest
}: ListRow) => ({
  ...rest,
  ...shownReview(rest),
  book: {
    id: bookId,
    title,
    authors,
    pageCount,
    duration,
    ...coverUrls(bookId, coverPath, coverTone),
    audiobookFileId,
    epubFileId,
    audiobookOnly,
  },
});

/** The books the user is reading now, most recently started first. */
export function listCurrent(db: Db, userId: string) {
  return readingList(db)
    .where(and(eq(reading.userId, userId), eq(reading.status, "reading")))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all()
    .map(toItem);
}

export type PageQuery = { cursor?: string; limit: number };

/** A page of read-throughs sorted newest first by `sortBy`, with the total. */
function pageOf(
  db: Db,
  where: SQL | undefined,
  sortBy: typeof reading.createdAt | typeof wantedAt | typeof reading.endedOn,
  { cursor, limit }: PageQuery,
  nullableSort = false,
) {
  const total =
    db.select({ n: count() }).from(reading).where(where).get()?.n ?? 0;
  let after: SQL | undefined;
  if (cursor) {
    if (sortBy === reading.createdAt || sortBy === wantedAt) {
      const [value, id] = decodeCursor(cursor, ["number", "string"]);
      const at = sql`${sortBy}`;
      after = or(lt(at, value), and(eq(at, value), lt(reading.id, id)));
    } else if (nullableSort) {
      const [value, id] = decodeCursor(cursor, ["string?", "string"]);
      after =
        value === null
          ? and(isNull(reading.endedOn), lt(reading.id, id))
          : or(
              isNull(reading.endedOn),
              lt(reading.endedOn, value),
              and(eq(reading.endedOn, value), lt(reading.id, id)),
            );
    } else {
      const [value, id] = decodeCursor(cursor, ["string", "string"]);
      after = or(
        lt(reading.endedOn, value),
        and(eq(reading.endedOn, value), lt(reading.id, id)),
      );
    }
  }
  const orderBy = nullableSort
    ? [asc(sql`(${sortBy} is null)`), desc(sortBy), desc(reading.id)]
    : [desc(sortBy), desc(reading.id)];
  const rows = readingList(db)
    .where(and(where, after))
    .orderBy(...orderBy)
    .limit(limit + 1)
    .all();
  const page = toPage(rows, limit, (row) => [
    sortBy === reading.endedOn
      ? nullableSort
        ? row.endedOn
        : (row.endedOn ?? "")
      : sortBy === wantedAt
        ? row.wantedAt
        : row.createdAt,
    row.id,
  ]);
  return { items: page.items.map(toItem), nextCursor: page.nextCursor, total };
}

/**
 * Books the user wants to read. "Within reach" means the household owns a
 * copy or an e-book file or has borrowed the book; everything else is the
 * wishlist. Both follow the one order the user gave their books.
 */
export function listWanted(
  db: Db,
  userId: string,
  reach: "within" | "wishlist",
  query: PageQuery,
) {
  const withinReach = or(owned, borrowed);
  return pageOf(
    db,
    and(
      eq(reading.userId, userId),
      eq(reading.status, "want"),
      reach === "within" ? withinReach : not(withinReach as SQL),
    ),
    wantedAt,
    query,
  );
}

/** Finished read-throughs, of one year or without a date. */
export function listFinished(
  db: Db,
  userId: string,
  year: number | "undated",
  query: PageQuery,
) {
  const mine = and(eq(reading.userId, userId), eq(reading.status, "read"));
  return year === "undated"
    ? pageOf(db, and(mine, isNull(reading.endedOn)), reading.createdAt, query)
    : pageOf(
        db,
        and(mine, like(reading.endedOn, `${String(year).padStart(4, "0")}-%`)),
        reading.endedOn,
        query,
      );
}

export function listAbandoned(db: Db, userId: string, query: PageQuery) {
  return pageOf(
    db,
    and(eq(reading.userId, userId), eq(reading.status, "abandoned")),
    reading.endedOn,
    query,
    true,
  );
}
