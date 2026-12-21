import deGenres from "./de/genres.ts";
import enGenres from "./en/genres.ts";

/**
 * The names of one built-in genre in every language, as the interface shows it
 * until someone renames it. Kept apart from `resources` so the server can check
 * names against them without carrying every other text.
 */
export function builtInGenreNamesOf(key: string): string[] {
  const k = key as keyof typeof enGenres.builtIn;
  return [enGenres.builtIn[k], deGenres.builtIn[k]].filter(
    (name): name is string => typeof name === "string",
  );
}
