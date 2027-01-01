// The Reading screens' answers from the local copy, equal to what the
// /reading endpoints answer for the same data, with every list at once. The
// rules mirror apps/server/src/features/reading/; the parity tests
// in reading.test.ts compare the two.

import { shownReview, zoneShifts } from "@hootshelf/core";
import * as queries from "@hootshelf/queries";
import {
  and,
  asc,
  desc,
  eq,
  isNull,
  like,
  ne,
  not,
  type SQL,
  sql,
} from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { coverUrls, source } from "./library.ts";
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
import { latestEntry, latestFirst } from "./share.ts";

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
export type NextBooks = InferResponseType<
  ReadingApi["books"][":bookId"]["next"]["$get"],
  200
>;
export type HouseholdActivity = Omit<
  InferResponseType<ReadingApi["household"]["activity"]["$get"], 200>,
  "nextCursor"
>;
export type HouseholdActivityEvent = HouseholdActivity["items"][number];
export type HouseholdCurrent = InferResponseType<
  ReadingApi["household"]["current"]["$get"],
  200
>;

// These are correlated with the reading row, which only works in selects that
// join another table: in the fields of a select from one table Drizzle leaves
// out the table names.
/** Whether the household owns the read book as a copy or an e-book file. */
export const owned = sql`(exists (select 1 from ${copy} where ${copy.bookId} = ${reading.bookId}) or exists (select 1 from ${bookFile} where ${bookFile.bookId} = ${reading.bookId}))`;
const activeBorrowOf = (bookId: typeof reading.bookId | string) =>
  and(
    eq(loan.bookId, bookId),
    eq(loan.direction, "borrowed"),
    isNull(loan.endedOn),
  );
/** The server's `audiobookOnly`, for the read book. */
export const audiobookOnly = sql<number>`(exists (select 1 from ${bookFile} where ${bookFile.bookId} = ${reading.bookId}) and not exists (select 1 from ${bookFile} where ${bookFile.bookId} = ${reading.bookId} and ${bookFile.format} <> 'audio') and not exists (select 1 from ${copy} where ${copy.bookId} = ${reading.bookId}))`;
const borrowed = sql`exists (select 1 from ${loan} where ${activeBorrowOf(reading.bookId)})`;
/** Who the household has a book on a borrowed loan from now. */
const borrowedFrom = (bookId: typeof reading.bookId | string) =>
  sql<
    string | null
  >`(select ${contact.name} from ${loan} join ${contact} on ${contact.id} = ${loan.contactId} where ${activeBorrowOf(bookId)} order by ${loan.startedOn} desc, ${loan.id} limit 1)`;
/** The read book's audiobook file, if it has one (at most one per book). */
const audiobookFileId = sql<
  string | null
>`(select ${bookFile.id} from ${bookFile} where ${bookFile.bookId} = ${reading.bookId} and ${bookFile.format} = 'audio')`;
/** The read book's readable (non-protected) EPUB file, if it has one (at most one per book). */
const epubFileId = sql<
  string | null
>`(select ${bookFile.id} from ${bookFile} where ${bookFile.bookId} = ${reading.bookId} and ${bookFile.format} = 'epub' and ${bookFile.isProtected} = 0)`;

/** The server's `wantedAt`: a wanted book's place, the highest on top. */
export const wantedAt = sql<number>`coalesce(${reading.wantOrder}, ${reading.createdAt})`;

const listColumns = {
  id: reading.id,
  status: reading.status,
  startedOn: reading.startedOn,
  endedOn: reading.endedOn,
  rating: reading.rating,
  note: reading.note,
  ...latestEntry,
  inLibrary: owned.mapWith(Boolean),
  borrowedFrom: borrowedFrom(reading.bookId),
  bookId: book.id,
  title: book.title,
  authors: book.authors,
  pageCount: book.pageCount,
  duration: book.duration,
  coverPath: book.coverPath,
  coverTone: book.coverTone,
  audiobookFileId,
  epubFileId,
  audiobookOnly: audiobookOnly.mapWith(Boolean),
};

/** The user's read-throughs matching `where`, highest `sortBy` first. */
function readingList(
  db: LocalDb,
  where: SQL | undefined,
  sortBy: typeof reading.createdAt | typeof wantedAt | typeof reading.endedOn,
  nullableSort = false,
): ReadingList {
  const orderBy = nullableSort
    ? [asc(sql`(${sortBy} is null)`), desc(sortBy), desc(reading.id)]
    : [desc(sortBy), desc(reading.id)];
  const items = db
    .select(listColumns)
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(where)
    .orderBy(...orderBy)
    .all()
    .map(
      ({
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
        ...rest
      }) => ({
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
      }),
    );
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
 * wishlist. Both follow the one order the user gave their books, and without
 * `reach` they come together in it.
 */
export function listWanted(
  db: LocalDb,
  userId: string,
  reach?: "within" | "wishlist",
) {
  const withinReach = sql`(${owned} or ${borrowed})`;
  return readingList(
    db,
    and(
      eq(reading.userId, userId),
      eq(reading.status, "want"),
      reach && (reach === "within" ? withinReach : not(withinReach)),
    ),
    wantedAt,
  );
}

type HouseholdWishlistsAnswer = InferResponseType<
  ReadingApi["household"]["wishlists"]["$get"],
  200
>;

/** The other members' wishlists without what is taken, which only the server says. */
export function listHouseholdWishlists(db: LocalDb, userId: string) {
  const rows = db
    .select({
      id: reading.id,
      userId: member.id,
      userName: member.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .innerJoin(member, eq(member.id, reading.userId))
    .where(
      and(
        ne(reading.userId, userId),
        eq(reading.status, "want"),
        not(sql`(${owned} or ${borrowed})`),
      ),
    )
    // Not `wantedAt`: others' `wantOrder` only counts, so it cannot be compared
    // with a moment. A wish without one goes below those that have one.
    .orderBy(
      asc(member.name),
      asc(member.id),
      desc(reading.wantOrder),
      desc(reading.createdAt),
      desc(reading.id),
    )
    .all();
  type List = HouseholdWishlistsAnswer["items"][number];
  const lists = new Map<
    string,
    {
      user: List["user"];
      wishes: Pick<List["wishes"][number], "id" | "book">[];
    }
  >();
  for (const row of rows) {
    const list = lists.get(row.userId) ?? {
      user: { id: row.userId, name: row.userName },
      wishes: [],
    };
    lists.set(row.userId, list);
    list.wishes.push({
      id: row.id,
      book: {
        id: row.bookId,
        title: row.title,
        authors: row.authors,
        thumbnailUrl: coverUrls(row.bookId, row.coverPath, row.coverTone)
          .thumbnailUrl,
      },
    });
  }
  return { items: [...lists.values()] };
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
        and(mine, like(reading.endedOn, `${String(year).padStart(4, "0")}-%`)),
        reading.endedOn,
      );
}

/** A year's list of finished read-throughs by month (1 to 12), the latest first. */
export function finishedByMonth(
  items: ReadingItem[],
): { month: number; items: ReadingItem[] }[] {
  const months = new Map<number, ReadingItem[]>();
  for (const item of items) {
    const month = Number(item.endedOn?.slice(5, 7));
    const others = months.get(month);
    if (others) others.push(item);
    else months.set(month, [item]);
  }
  return [...months].map(([month, items]) => ({ month, items }));
}

export function listAbandoned(db: LocalDb, userId: string) {
  return readingList(
    db,
    and(eq(reading.userId, userId), eq(reading.status, "abandoned")),
    reading.endedOn,
    true,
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
      rating: reading.rating,
      note: reading.note,
      format: reading.format,
      createdAt: reading.createdAt,
    })
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all();
  const lender =
    db.all<{ name: string | null }>(
      sql`select ${borrowedFrom(bookId)} as "name"`,
    )[0]?.name ?? null;
  if (!current) {
    return {
      current: null,
      earlier: [],
      onWishlist: false,
      borrowedFrom: lender,
    };
  }
  const entries = db
    .select({
      id: readingProgress.id,
      date: readingProgress.date,
      page: readingProgress.page,
      time: readingProgress.time,
    })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(eq(readingProgress.readingId, current.id))
    .orderBy(latestFirst, desc(readingProgress.id))
    .all();
  const latest = db
    .select(latestEntry)
    .from(reading)
    .where(eq(reading.id, current.id))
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
    current: {
      ...current,
      ...shownReview(current),
      page: latest?.page ?? null,
      time: latest?.time ?? null,
      entries,
    },
    earlier: earlier.map(({ createdAt: _, ...readThrough }) => readThrough),
    onWishlist,
    borrowedFrom: lender,
  };
}

/** What the user could read after a book; null where the API answers 404. */
export const nextBooks = (
  db: LocalDb,
  userId: string,
  bookId: string,
): NextBooks | null =>
  hasBook(db, bookId)
    ? { items: queries.nextBooks(db, source, userId, bookId) }
    : null;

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
      rating: reading.rating,
      note: reading.note,
    })
    .from(reading)
    .innerJoin(member, eq(member.id, reading.userId))
    .where(eq(reading.bookId, bookId))
    .orderBy(asc(member.name), desc(reading.createdAt), desc(reading.id))
    .all();
  const seen = new Set([userId]);
  const items = rows
    .filter((row) => !seen.has(row.userId) && seen.add(row.userId))
    .map(({ userId: id, name, ...status }) => ({
      user: { id, name },
      ...status,
      ...shownReview(status),
    }));
  return { items };
}

type ActivityKind = HouseholdActivityEvent["kind"];

const addedPreviewLimit = 4;

type ActivityRow = {
  id: string;
  kind: ActivityKind;
  day: string;
  at: number | null;
  userId: string;
  userName: string;
  bookId: string | null;
  title: string | null;
  authors: string | null;
  coverPath: string | null;
  coverTone: string | null;
  bookCount: number;
  rating: number | null;
  note: string | null;
};

type AddedPreviewRow = {
  userId: string;
  day: string;
  id: string;
  title: string;
  authors: string;
  coverPath: string | null;
  coverTone: string | null;
};

/**
 * `"book"."created_at"` as a `YYYY-MM-DD` day in the client's time zone
 * (UTC without one), mirroring `addedDay` in
 * apps/server/src/features/reading/added-day.ts.
 */
function addedDay(db: LocalDb, timeZone: string | undefined): SQL {
  // `all`, not `get`: see `keptVersion`. An open statement would stop the
  // `vacuum` of signing out too.
  const range = timeZone
    ? db.all<{ from: number | null; to: number | null }>(sql`
        select min("created_at") as "from", max("created_at") as "to"
        from "book" where "created_by" is not null
      `)[0]
    : undefined;
  const shifts = zoneShifts(timeZone, range?.from ?? 0, range?.to ?? 0);
  const number = (value: number) => sql.raw(String(Math.trunc(value)));
  const last = shifts.at(-1)?.offset ?? 0;
  const offset =
    shifts.length === 1
      ? number(last)
      : sql`case ${sql.join(
          shifts.flatMap(({ offset, until }) =>
            until === null
              ? []
              : [
                  sql`when "book"."created_at" < ${number(until)} then ${number(offset)}`,
                ],
          ),
          sql` `,
        )} else ${number(last)} end`;
  return last === 0 && shifts.length === 1
    ? sql`strftime('%Y-%m-%d', "book"."created_at" / 1000, 'unixepoch')`
    : sql`strftime('%Y-%m-%d', ("book"."created_at" + ${offset}) / 1000, 'unixepoch')`;
}

/**
 * Household reading activity (started, finished, abandoned, added), newest
 * first, mirroring `GET /reading/household/activity`. Multiple books added by
 * the same person on the same day (in `timeZone`, UTC without it) are grouped
 * into one event.
 */
export function listHouseholdActivity(
  db: LocalDb,
  userId: string,
  timeZone?: string,
): HouseholdActivity {
  const day = addedDay(db, timeZone);
  const rows = db.all<ActivityRow>(sql`
    with activity as (
      select
        "reading"."id" as "id",
        'started' as "kind",
        2 as "kind_rank",
        "reading"."started_on" as "day",
        null as "at",
        "reading"."user_id" as "user_id",
        "reading"."book_id" as "book_id",
        1 as "book_count",
        null as "rating",
        null as "note"
      from "reading"
      where "reading"."started_on" is not null

      union all

      select
        "reading"."id" as "id",
        'finished' as "kind",
        4 as "kind_rank",
        "reading"."ended_on" as "day",
        null as "at",
        "reading"."user_id" as "user_id",
        "reading"."book_id" as "book_id",
        1 as "book_count",
        "reading"."rating" as "rating",
        "reading"."note" as "note"
      from "reading"
      where "reading"."status" = 'read' and "reading"."ended_on" is not null

      union all

      select
        "reading"."id" as "id",
        'abandoned' as "kind",
        3 as "kind_rank",
        "reading"."ended_on" as "day",
        null as "at",
        "reading"."user_id" as "user_id",
        "reading"."book_id" as "book_id",
        1 as "book_count",
        "reading"."rating" as "rating",
        "reading"."note" as "note"
      from "reading"
      where "reading"."status" = 'abandoned' and "reading"."ended_on" is not null

      union all

      select
        "book"."created_by" || ':' || ${day} as "id",
        'added' as "kind",
        1 as "kind_rank",
        ${day} as "day",
        max("book"."created_at") as "at",
        "book"."created_by" as "user_id",
        null as "book_id",
        count(*) as "book_count",
        null as "rating",
        null as "note"
      from "book"
      where "book"."created_by" is not null
      group by "book"."created_by", ${day}
    )
    select
      "a"."id" as "id",
      "a"."kind" as "kind",
      "a"."day" as "day",
      "a"."at" as "at",
      "a"."user_id" as "userId",
      "member"."name" as "userName",
      "a"."book_id" as "bookId",
      "book"."title" as "title",
      "book"."authors" as "authors",
      "book"."cover_path" as "coverPath",
      "book"."cover_tone" as "coverTone",
      "a"."book_count" as "bookCount",
      "a"."rating" as "rating",
      "a"."note" as "note"
    from activity as "a"
    inner join "member" on "member"."id" = "a"."user_id"
    left join "book" on "book"."id" = "a"."book_id"
    order by "a"."day" desc, "a"."kind_rank" desc, "a"."id" desc
  `);

  const previewRows = db.all<AddedPreviewRow>(sql`
    with ranked as (
      select
        "book"."created_by" as "userId",
        ${day} as "day",
        "book"."id" as "id",
        "book"."title" as "title",
        "book"."authors" as "authors",
        "book"."cover_path" as "coverPath",
        "book"."cover_tone" as "coverTone",
        row_number() over (
          partition by "book"."created_by", ${day}
          order by "book"."created_at" desc, "book"."id" desc
        ) as "rn"
      from "book"
      where "book"."created_by" is not null
    )
    select "userId", "day", "id", "title", "authors", "coverPath", "coverTone"
    from ranked
    where "rn" <= ${addedPreviewLimit}
    order by "userId", "day", "rn"
  `);

  const previews = new Map<string, HouseholdActivityEvent["books"]>();
  for (const row of previewRows) {
    const key = `${row.userId}:${row.day}`;
    const list = previews.get(key) ?? [];
    list.push({
      id: row.id,
      title: row.title,
      authors: JSON.parse(row.authors) as string[],
      thumbnailUrl: coverUrls(row.id, row.coverPath, row.coverTone)
        .thumbnailUrl,
    });
    previews.set(key, list);
  }

  const items: HouseholdActivityEvent[] = rows.map((row) => {
    const books =
      row.kind === "added"
        ? (previews.get(`${row.userId}:${row.day}`) ?? [])
        : [
            {
              id: row.bookId ?? "",
              title: row.title ?? "",
              authors: JSON.parse(row.authors ?? "[]") as string[],
              thumbnailUrl: coverUrls(
                row.bookId ?? "",
                row.coverPath,
                row.coverTone,
              ).thumbnailUrl,
            },
          ];
    const [first] = books;
    return {
      id: row.id,
      kind: row.kind,
      day: row.day,
      at: row.at,
      own: row.userId === userId,
      user: { id: row.userId, name: row.userName },
      book: first ?? {
        id: "",
        title: "",
        authors: [],
        thumbnailUrl: null,
      },
      books,
      bookCount: row.bookCount,
      rating: row.rating,
      note: row.note,
    };
  });

  return { items, total: items.length };
}

/**
 * Books other household members are reading now, newest first, mirroring
 * `GET /reading/household/current`.
 */
export function listHouseholdCurrent(
  db: LocalDb,
  userId: string,
): HouseholdCurrent {
  const items = db
    .select({
      id: reading.id,
      startedOn: reading.startedOn,
      userId: member.id,
      userName: member.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(reading)
    .innerJoin(member, eq(member.id, reading.userId))
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(and(eq(reading.status, "reading"), ne(reading.userId, userId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all()
    .map((row) => ({
      id: row.id,
      startedOn: row.startedOn,
      user: { id: row.userId, name: row.userName },
      book: {
        id: row.bookId,
        title: row.title,
        authors: row.authors,
        thumbnailUrl: coverUrls(row.bookId, row.coverPath, row.coverTone)
          .thumbnailUrl,
      },
    }));
  return { items };
}
