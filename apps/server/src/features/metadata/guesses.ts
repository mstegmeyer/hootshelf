import { fold } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import type { Catalogues } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { genre, series } from "../../db/schema.ts";
import type { createMatcher } from "../books/matches.ts";
import { guessBinding } from "./guess-binding.ts";
import { guessGenre } from "./guess-genre.ts";
import { previewOf } from "./service.ts";
import type { Candidate } from "./source.ts";

/** The series with the id and name it has in the library; a null id if it is not there. */
export function inLibrary(
  db: Db,
  { name, position }: { name: string; position: number | null },
) {
  const known = db
    .select({ id: series.id, name: series.name })
    .from(series)
    .where(eq(series.foldedName, fold(name)))
    .get();
  return { id: known?.id ?? null, name: known?.name ?? name, position };
}

/** The built-in genre that the categories make clear, if the library still has it. */
export function genreIdOf(
  db: Db,
  categories: string[],
  subtitle: string | null,
) {
  const key = guessGenre(categories, subtitle).genre;
  if (!key) return null;
  return (
    db.select({ id: genre.id }).from(genre).where(eq(genre.key, key)).get()
      ?.id ?? null
  );
}

/**
 * A lookup's result as clients get it: the books of the library it may be
 * (`matches`), the categories turned into a guess of a built-in genre that
 * still exists, the binding statements into a copy format, and the cover as a
 * browser can show it. A book whose ISBN the library has gets no genre guess,
 * because it can only be added to that book, which keeps its genre; a copy
 * added to it still takes the format.
 */
export function withGuesses(
  db: Db,
  catalogues: Catalogues,
  match: ReturnType<typeof createMatcher>,
  found: Candidate,
) {
  const { categories, bindings, ...candidate } = found;
  const matches = match({
    isbns: found.isbn13 ? [found.isbn13] : [],
    title: found.title,
    subtitle: found.subtitle,
    authors: found.authors,
  });
  const hasIsbnMatch = matches.some((m) => m.reason === "isbn");
  return {
    ...candidate,
    coverPreviewUrl: previewOf(catalogues, found.coverUrl),
    matches,
    genreId: hasIsbnMatch ? null : genreIdOf(db, categories, found.subtitle),
    format: guessBinding(bindings),
    series: !hasIsbnMatch && found.series ? inLibrary(db, found.series) : null,
  };
}
