import { eq } from "drizzle-orm";
import type { Catalogues } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { genre } from "../../db/schema.ts";
import type { createMatcher } from "../books/matches.ts";
import { guessBinding } from "./guess-binding.ts";
import { guessGenre } from "./guess-genre.ts";
import { previewOf } from "./service.ts";
import type { Candidate } from "./source.ts";

/**
 * A lookup's result as clients get it: the books of the library it may be
 * (`matches`), the categories turned into a guess of a built-in genre that
 * still exists, the binding statements into a copy format, and the cover as a
 * browser can show it. A book whose ISBN the library has gets no genre guess,
 * because it can only be added to that book, which keeps its genre; a copy
 * added to it still takes the format.
 */
export async function withGuesses(
  db: Db,
  catalogues: Catalogues,
  match: ReturnType<typeof createMatcher>,
  found: Candidate,
) {
  const { categories, bindings, ...candidate } = found;
  const matches = await match({
    isbns: found.isbn13 ? [found.isbn13] : [],
    title: found.title,
    authors: found.authors,
  });
  const key = matches.some((m) => m.reason === "isbn")
    ? null
    : guessGenre(categories, found.subtitle).genre;
  const genreId = key
    ? (db.select({ id: genre.id }).from(genre).where(eq(genre.key, key)).get()
        ?.id ?? null)
    : null;
  return {
    ...candidate,
    coverPreviewUrl: previewOf(catalogues, found.coverUrl),
    matches,
    genreId,
    format: guessBinding(bindings),
  };
}
