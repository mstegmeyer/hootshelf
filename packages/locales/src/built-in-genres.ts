import deGenres from "./de/genres.ts";
import enGenres from "./en/genres.ts";
import esGenres from "./es/genres.ts";
import frGenres from "./fr/genres.ts";
import itGenres from "./it/genres.ts";
import nlGenres from "./nl/genres.ts";

/**
 * The names of one built-in genre in every language, as the interface shows it
 * until someone renames it. Kept apart from `resources` so the server can check
 * names against them without carrying every other text.
 */
export function builtInGenreNamesOf(key: string): string[] {
  const k = key as keyof typeof enGenres.builtIn;
  return [enGenres, deGenres, frGenres, esGenres, itGenres, nlGenres]
    .map((genres) => genres.builtIn[k])
    .filter((name): name is string => typeof name === "string");
}

/** The English name of a built-in genre, or the key itself when it has none. */
export function builtInGenreNameEn(key: string): string {
  const name = enGenres.builtIn[key as keyof typeof enGenres.builtIn];
  return typeof name === "string" ? name : key;
}
