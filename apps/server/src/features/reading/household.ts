import { shownReview } from "@hootshelf/core";
import { and, asc, desc, eq, ne, type SQL, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Db } from "../../db/client.ts";
import { book, reading, user } from "../../db/schema.ts";
import { coverUrls } from "../books/covers.ts";
import { findBook } from "../books/find.ts";
import { addedDay } from "./added-day.ts";
import type { PageQuery } from "./lists.ts";

/** The other household members' current status for a book. */
export function householdReading(db: Db, userId: string, bookId: string) {
  findBook(db, bookId);
  const rows = db
    .select({
      userId: reading.userId,
      name: user.name,
      status: reading.status,
      startedOn: reading.startedOn,
      endedOn: reading.endedOn,
      rating: reading.rating,
      note: reading.note,
    })
    .from(reading)
    .innerJoin(user, eq(user.id, reading.userId))
    .where(eq(reading.bookId, bookId))
    .orderBy(asc(user.name), desc(reading.createdAt), desc(reading.id))
    .all();
  const seen = new Set([userId]);
  return rows
    .filter((row) => !seen.has(row.userId) && seen.add(row.userId))
    .map(({ userId: id, name, ...status }) => ({
      user: { id, name },
      ...status,
      ...shownReview(status),
    }));
}

export const activityKinds = [
  "started",
  "finished",
  "abandoned",
  "added",
] as const;

export type ActivityKind = (typeof activityKinds)[number];

/** Ordering within the same day (newest first): finished > abandoned > started > added. */
const kindRank: Record<ActivityKind, number> = {
  finished: 4,
  abandoned: 3,
  started: 2,
  added: 1,
};

function isActivityKind(value: string): value is ActivityKind {
  return value in kindRank;
}

const activityCte = (day: SQL) => sql`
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
`;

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
 * The preview books of the given `added` events in one statement, at most
 * `addedPreviewLimit` each, newest first, keyed by `userId:day`.
 */
function addedBooksFor(
  db: Db,
  events: { userId: string; day: string }[],
  dayOf: SQL,
) {
  const previews = new Map<
    string,
    {
      id: string;
      title: string;
      authors: string[];
      thumbnailUrl: string | null;
    }[]
  >();
  if (events.length === 0) return previews;
  const pairs = sql.join(
    events.map(({ userId, day }) => sql`(${userId}, ${day})`),
    sql`, `,
  );
  const rows = db.all<AddedPreviewRow>(sql`
    with ranked as (
      select
        "book"."created_by" as "userId",
        ${dayOf} as "day",
        "book"."id" as "id",
        "book"."title" as "title",
        "book"."authors" as "authors",
        "book"."cover_path" as "coverPath",
        "book"."cover_tone" as "coverTone",
        row_number() over (
          partition by "book"."created_by", ${dayOf}
          order by "book"."created_at" desc, "book"."id" desc
        ) as "rn"
      from "book"
      where "book"."created_by" is not null
        and ("book"."created_by", ${dayOf}) in (values ${pairs})
    )
    select "userId", "day", "id", "title", "authors", "coverPath", "coverTone"
    from ranked
    where "rn" <= ${addedPreviewLimit}
    order by "userId", "day", "rn"
  `);
  for (const row of rows) {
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
  return previews;
}

/** The total only needs its own statement when a cursor leaves no row to carry it. */
function countActivity(db: Db, dayOf: SQL) {
  return (
    db.get<{ n: number }>(
      sql`${activityCte(dayOf)} select count(*) as "n" from activity`,
    )?.n ?? 0
  );
}

/**
 * Household reading activity (started, finished, abandoned, added), newest
 * first. Multiple books added by the same person on the same day are grouped
 * into one event. Ordered by day, then kind, then id for a stable cursor.
 */
export function listHouseholdActivity(
  db: Db,
  userId: string,
  { cursor, limit, timeZone }: PageQuery & { timeZone?: string },
) {
  const day = addedDay(db, timeZone);
  let after = sql``;
  if (cursor) {
    const [day, kind, id] = decodeCursor(cursor, [
      "string",
      "string",
      "string",
    ]);
    if (!isActivityKind(kind)) {
      throw new ApiError(400, "bad_request", "Invalid cursor");
    }
    const rank = kindRank[kind];
    after = sql`where ("a"."day", "a"."kind_rank", "a"."id") < (${day}, ${rank}, ${id})`;
  }
  const rows = db.all<ActivityRow & { total: number }>(sql`
    ${activityCte(day)}
    select
      "a"."id" as "id",
      "a"."kind" as "kind",
      "a"."day" as "day",
      "a"."at" as "at",
      "a"."user_id" as "userId",
      "user"."name" as "userName",
      "a"."book_id" as "bookId",
      "book"."title" as "title",
      "book"."authors" as "authors",
      "book"."cover_path" as "coverPath",
      "book"."cover_tone" as "coverTone",
      "a"."book_count" as "bookCount",
      "a"."rating" as "rating",
      "a"."note" as "note",
      (select count(*) from activity) as "total"
    from activity as "a"
    inner join "user" on "user"."id" = "a"."user_id"
    left join "book" on "book"."id" = "a"."book_id"
    ${after}
    order by "a"."day" desc, "a"."kind_rank" desc, "a"."id" desc
    limit ${limit + 1}
  `);
  const page = toPage(rows, limit, (row) => [row.day, row.kind, row.id]);
  const previews = addedBooksFor(
    db,
    page.items.filter((row) => row.kind === "added"),
    day,
  );
  return {
    items: page.items.map((row) => {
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
    }),
    nextCursor: page.nextCursor,
    total: rows[0]?.total ?? countActivity(db, day),
  };
}

/** Books other household members are reading now, most recently started first. */
export function listHouseholdCurrent(db: Db, userId: string) {
  return db
    .select({
      id: reading.id,
      startedOn: reading.startedOn,
      userId: user.id,
      userName: user.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(reading)
    .innerJoin(user, eq(user.id, reading.userId))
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
}
