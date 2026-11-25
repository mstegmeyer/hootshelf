import type { resources } from "@hootshelf/locales";
import { useTranslation } from "react-i18next";
import type { GenreItem } from "../../data/genres.ts";

type GenreRef = Pick<GenreItem, "key" | "name">;
type BuiltInKey = keyof typeof resources.en.genres.builtIn;

/**
 * A genre's name as people see it: a built-in one in the interface language
 * until someone renames it.
 */
export function useGenreName() {
  const { t } = useTranslation("genres");
  return (genre: GenreRef) =>
    genre.name ?? t(`builtIn.${genre.key as BuiltInKey}`);
}
