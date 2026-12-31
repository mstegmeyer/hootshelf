import { and, asc, desc, eq, not, or, type SQL, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import { book, reading, user } from "../../db/schema.ts";
import { borrowed, owned, type Tx } from "../reading/status.ts";
import { wantedAt } from "../reading/want-place.ts";

const firstIsbn = sql<
  string | null
>`(select min("book_identifier"."isbn13") from "book_identifier" where "book_identifier"."book_id" = "reading"."book_id")`;

/** A book is on a wishlist while it is wanted and out of reach. */
const onWishlist = and(
  eq(reading.status, "want"),
  not(or(owned, borrowed) as SQL),
);

const select = (db: Db | Tx) =>
  db
    .select({
      id: reading.id,
      userId: user.id,
      userName: user.name,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
      isbn: firstIsbn,
      wantOrder: reading.wantOrder,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .innerJoin(user, eq(user.id, reading.userId));

/** Wishes by wisher's name, each one's in the order of their list. */
export function listWishes(db: Db | Tx, of: SQL) {
  return select(db)
    .where(and(onWishlist, of))
    .orderBy(asc(user.name), asc(user.id), desc(wantedAt), desc(reading.id))
    .all();
}

/** A wish that is on its wisher's wishlist now; 404 `not_found` otherwise. */
export function findWish(db: Db, wishId: string) {
  const found = select(db)
    .where(and(onWishlist, eq(reading.id, wishId)))
    .get();
  if (!found) throw new ApiError(404, "not_found", "Not on a wishlist");
  return found;
}
