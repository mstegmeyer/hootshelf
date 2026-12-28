import type { Catalogues } from "../../config.ts";
import { lookupIsbn, merge, searchBooks } from "./service.ts";
import type { Candidate } from "./source.ts";
import { isSureMatch, searchQuery, sharesMainTitle } from "./title-match.ts";

/** A book as its file describes it. */
export type WantedDetails = {
  isbns: string[];
  /** ISBNs in the book's text, which may be other books'. */
  printedIsbns: string[];
  title: string;
  authors: string[];
  language: string | null;
};

export const foundBy = ["isbn", "printed_isbn", "title_author"] as const;

export type FoundDetails = {
  /** What led to the match; `title_author` finds the book, not the edition. */
  foundBy: (typeof foundBy)[number] | null;
  match: Candidate | null;
  /** What a search found, for the user to choose from; empty without one. */
  candidates: Candidate[];
};

/** A book names its own ISBNs, print and e-book, before those of others. */
const maxLookups = 3;

/** The sure ones in the book's language, else those that state none, else all. */
function inLanguage(sure: Candidate[], language: string | null) {
  const same = sure.filter((found) => found.language === language);
  const unstated = sure.filter((found) => found.language === null);
  return [same, unstated, sure].find((list) => list.length > 0) ?? [];
}

async function findByTitle(
  catalogues: Catalogues,
  wanted: WantedDetails,
): Promise<FoundDetails | "unavailable"> {
  const search = (authors: string[]) =>
    searchBooks(catalogues, searchQuery({ ...wanted, authors }));
  let candidates = await search(wanted.authors);
  if (candidates.length === 0 && wanted.authors.length > 0) {
    candidates = await search([]);
  }
  if (candidates === "unavailable") return "unavailable";
  const editions = inLanguage(
    candidates.filter((found) => isSureMatch(wanted, found)),
    wanted.language,
  );
  const best = editions.find((found) => found.isbn13) ?? editions[0];
  if (!best) return { foundBy: null, match: null, candidates };
  // A search leaves out much of what a lookup knows, such as the pages.
  const looked = best.isbn13
    ? await lookupIsbn(catalogues, best.isbn13)
    : "not_found";
  const match = editions
    .filter((found) => found !== best)
    .reduce(merge, typeof looked === "string" ? best : merge(looked, best));
  // Another edition's pages would put the reading progress off; an EPUB's own
  // text tells them better.
  return {
    foundBy: "title_author",
    match: { ...match, pageCount: null },
    candidates,
  };
}

/**
 * Looks a file's book up: by its ISBNs, by those printed in it whose title
 * fits, then by title and first author. When no result of that search is
 * surely the book, the match is null and the choice the user's. `unavailable`
 * when a catalogue that might know the book did not answer.
 */
export async function findDetails(
  catalogues: Catalogues,
  wanted: WantedDetails,
): Promise<FoundDetails | "unavailable"> {
  for (const by of ["isbn", "printed_isbn"] as const) {
    const isbns = by === "isbn" ? wanted.isbns : wanted.printedIsbns;
    for (const isbn of isbns.slice(0, maxLookups)) {
      const found = await lookupIsbn(catalogues, isbn);
      if (found === "unavailable") return "unavailable";
      if (found === "not_found") continue;
      if (by === "isbn" || sharesMainTitle(wanted, found)) {
        return { foundBy: by, match: found, candidates: [] };
      }
    }
  }
  return findByTitle(catalogues, wanted);
}
