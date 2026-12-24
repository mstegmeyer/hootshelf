import type { resources } from "@hootshelf/locales";
import type { TFunction } from "i18next";

type Source = keyof typeof resources.en.books.sources;

/**
 * The names of the catalogues a book's data is from. A newer server may know
 * catalogues that this app has no name for.
 */
export function sourceNames(t: TFunction<"books">, sources: string[]) {
  const names = sources.map((source) =>
    t([`sources.${source as Source}`, "sources.other"]),
  );
  return [...new Set(names)];
}
