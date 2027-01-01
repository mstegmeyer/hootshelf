import { maxPages } from "@hootshelf/core";
import type { Catalogues } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { bookLimits, cut } from "./limits.ts";
import { catalogueChanges } from "./refresh.ts";
import type { BookInput } from "./service.ts";

const compared = [
  "title",
  "subtitle",
  "authors",
  "description",
  "pageCount",
  "publishedYear",
  "language",
  "genreId",
] as const;
type Differing = Partial<Pick<BookInput, (typeof compared)[number]>>;

/** What `PATCH /books/{id}` takes of it: long texts cut, other excess dropped. */
function asPatched(changes: Partial<BookInput>): Differing {
  const { authors, pageCount, publishedYear } = changes;
  return {
    title: cut(changes.title, bookLimits.title),
    subtitle: cut(changes.subtitle, bookLimits.subtitle),
    authors: authors
      ?.flatMap((name) => cut(name, bookLimits.authors.length) ?? [])
      .slice(0, bookLimits.authors.count),
    description: cut(changes.description, bookLimits.description),
    pageCount:
      pageCount && pageCount >= 1 && pageCount <= maxPages
        ? pageCount
        : undefined,
    publishedYear:
      publishedYear != null && publishedYear >= 0 && publishedYear <= 9999
        ? publishedYear
        : undefined,
    language: cut(changes.language, bookLimits.language),
    genreId: changes.genreId,
  };
}

/** Text without what no person would call a difference. */
const plain = (value: unknown) =>
  JSON.stringify(value, (_key, part) =>
    typeof part === "string"
      ? part
          .normalize("NFC")
          .replace(/[\p{Pd}\u2212]/gu, "-")
          .replace(/[\u2018\u2019\u02bc\u2032\u00b4`]/g, "'")
          .replace(/\s+/g, " ")
          .trim()
      : part,
  );

/** In which details the book differs from the catalogues; changes nothing. */
export async function compareWithCatalogue(
  db: Db,
  catalogues: Catalogues,
  bookId: string,
) {
  const { current, found, changes } = await catalogueChanges(
    db,
    catalogues,
    bookId,
  );
  const offered = asPatched(changes);
  const fields = compared.filter((field) => {
    const theirs = offered[field];
    const mine = current[field];
    if (theirs === undefined) return false;
    if (field === "language") {
      return String(mine).toLowerCase() !== String(theirs).toLowerCase();
    }
    return plain(mine) !== plain(theirs);
  });
  const pick = (from: Differing) =>
    Object.fromEntries(
      fields.map((field) => [field, from[field]]),
    ) as Differing;
  return {
    mine: pick(current as Differing),
    theirs: pick(offered),
    sources: found.sources,
  };
}
