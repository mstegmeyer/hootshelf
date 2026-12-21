import { fold } from "@hootshelf/core";
import { builtInGenreNamesOf } from "@hootshelf/locales/built-in-genres";
import { asc, count, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import { book, genre } from "../../db/schema.ts";

const notFound = () => new ApiError(404, "not_found", "Genre not found");

/** Every genre with the number of books that have it. */
export function listGenres(db: Db) {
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

function assertExists(db: Db, id: string) {
  const found = db
    .select({ id: genre.id })
    .from(genre)
    .where(eq(genre.id, id))
    .get();
  if (!found) throw notFound();
}

function getGenre(db: Db, id: string) {
  const found = db
    .select({
      id: genre.id,
      key: genre.key,
      name: genre.name,
      bookCount: count(book.id),
    })
    .from(genre)
    .leftJoin(book, eq(book.genreId, genre.id))
    .where(eq(genre.id, id))
    .groupBy(genre.id)
    .get();
  if (!found) throw notFound();
  return found;
}

/**
 * Names that differ only in case or accents are the same name. A built-in genre
 * that was not renamed is shown under its name in every language, so those
 * count too.
 */
function assertNameFree(db: Db, name: string, id?: string) {
  const folded = fold(name);
  const taken = db
    .select({ id: genre.id, key: genre.key, name: genre.name })
    .from(genre)
    .all()
    .some((g) => {
      if (g.id === id) return false;
      const shown =
        g.name ?? (g.key !== null ? builtInGenreNamesOf(g.key) : []);
      return [shown].flat().some((n) => fold(n) === folded);
    });
  if (taken) {
    throw new ApiError(409, "genre_exists", "A genre with this name exists");
  }
}

export function assertGenreExists(
  db: Pick<DbOrTx, "select">,
  id: string | null | undefined,
) {
  if (!id) return;
  const found = db
    .select({ id: genre.id })
    .from(genre)
    .where(eq(genre.id, id))
    .get();
  if (!found) throw new ApiError(400, "bad_request", "Unknown genre");
}

export function createGenre(db: Db, name: string) {
  assertNameFree(db, name);
  const created = db.insert(genre).values({ name }).returning().get();
  return {
    id: created.id,
    key: created.key,
    name: created.name,
    bookCount: 0,
  };
}

/** A built-in genre keeps its key, so lookups still guess it. */
export function renameGenre(db: Db, id: string, name: string) {
  assertExists(db, id);
  assertNameFree(db, name, id);
  db.update(genre).set({ name }).where(eq(genre.id, id)).run();
  return getGenre(db, id);
}

/** The genre's books are left without a genre. */
export function deleteGenre(db: Db, id: string) {
  assertExists(db, id);
  db.transaction((tx) => {
    tx.update(book).set({ genreId: null }).where(eq(book.genreId, id)).run();
    tx.delete(genre).where(eq(genre.id, id)).run();
  });
}
