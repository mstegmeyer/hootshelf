import { ApiError } from "../../api/errors.ts";
import type { Catalogues } from "../../config.ts";
import type { Deps } from "../../deps.ts";
import { createMatcher } from "../books/matches.ts";
import { resolveCatalogues } from "../catalogues/service.ts";
import { findDetails, type WantedDetails } from "../metadata/find.ts";
import { withGuesses } from "../metadata/guesses.ts";
import type { Candidate } from "../metadata/source.ts";

// What the catalogues say about the books of the import folders.

/**
 * What the catalogues say about the book, for a client to show and to send
 * back as `details`. 502 `metadata_unavailable` when they do not answer.
 */
export async function lookUpForClient(
  { db, config }: Pick<Deps, "db" | "config">,
  userId: string,
  wanted: WantedDetails,
) {
  const catalogues = resolveCatalogues(db, config.catalogues);
  const found = await findDetails(catalogues, wanted);
  if (found === "unavailable") {
    throw new ApiError(
      502,
      "metadata_unavailable",
      "No metadata source could be reached",
    );
  }
  const match = createMatcher(db, userId);
  const shown = (candidate: Candidate) =>
    withGuesses(db, catalogues, match, candidate);
  return {
    foundBy: found.foundBy,
    match: found.match && shown(found.match),
    candidates: found.candidates.map(shown),
    doubtfulIsbns: found.doubtfulIsbns,
  };
}

/**
 * What the catalogues surely know about the book, to fill what its files leave
 * out; nothing when they do not know it or cannot be reached. A book with
 * neither ISBN nor author is not looked up: its title may be the name of a
 * file that is nobody else's business.
 */
export async function lookUpUnasked(
  catalogues: Catalogues,
  wanted: WantedDetails,
) {
  const { isbns, printedIsbns, authors } = wanted;
  if (![...isbns, ...printedIsbns, ...authors].length) return null;
  try {
    const found = await findDetails(catalogues, wanted);
    return found === "unavailable" ? null : found;
  } catch (error) {
    console.warn(`Lookup of ${wanted.title} for the import failed: ${error}`);
    return null;
  }
}
