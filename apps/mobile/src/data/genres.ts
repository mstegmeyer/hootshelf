// The genre list from the local copy, equal to GET /genres. The rules mirror
// apps/server/src/features/genres/service.ts.

import { ownedBook } from "@hootshelf/queries";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { source } from "./library.ts";
import { book, genre, type LocalDb } from "./schema.ts";

type Api = ReturnType<typeof createApi>;
export type GenreItem = InferResponseType<
  Api["genres"]["$get"],
  200
>["items"][number];

/** Every genre with the number of books that have it. */
export function listGenres(db: LocalDb): GenreItem[] {
  return db
    .select({
      id: genre.id,
      key: genre.key,
      name: genre.name,
      bookCount: count(book.id),
    })
    .from(genre)
    .leftJoin(book, eq(book.genreId, genre.id))
    .groupBy(genre.id)
    .orderBy(asc(genre.key), asc(genre.name))
    .all();
}

/** `listGenres` with the books that the Library shows for each genre. */
export function libraryGenres(db: LocalDb): GenreItem[] {
  const shown = new Map(
    db
      .select({ genreId: book.genreId, books: count() })
      .from(book)
      .where(ownedBook(source))
      .groupBy(book.genreId)
      .all()
      .map((row) => [row.genreId, row.books]),
  );
  return listGenres(db).map((genre) => ({
    ...genre,
    bookCount: shown.get(genre.id) ?? 0,
  }));
}

/** Of the books in the Library, which the number beside it leads to. */
export function booksWithoutGenre(db: LocalDb): number {
  const row = db
    .select({ books: count() })
    .from(book)
    .where(and(ownedBook(source), isNull(book.genreId)))
    .get();
  return row?.books ?? 0;
}
