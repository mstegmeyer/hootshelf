import type { Candidate } from "../books/queries";
import { type Details, type FileBook, fetchedDetails } from "./choices";

/** What the catalogues made of a row, while the page is open. */
export type RowLookup<C = Candidate> =
  | { state: "fetching" }
  | {
      state: "found";
      details: Details;
      /** Null keeps the file's cover. */
      coverPreviewUrl: string | null;
      /** The search's results when the edition is not certain, to pick another. */
      candidates: C[];
    }
  | { state: "unsure"; details: Details; candidates: C[] }
  | { state: "failed"; reason: "notFound"; details: Details }
  | { state: "failed"; reason: "unavailable" };

/** What the import is sent for the row; null leaves the lookup to the server. */
export const detailsOf = (lookup: RowLookup<unknown>) =>
  "details" in lookup ? lookup.details : null;

type Found = Parameters<typeof fetchedDetails>[1] & {
  isbn13: string | null;
  coverPreviewUrl: string | null;
};

type Item = { book: FileBook; coverUrl: string | null };

type Answer<C> = {
  foundBy: "isbn" | "printed_isbn" | "title_author" | null;
  match: C | null;
  candidates: C[];
};

/** The details of an edition that is certainly the book's, with its ISBN. */
const editionOf = <C extends Found>(
  { book }: Item,
  found: C,
  candidates: C[],
): RowLookup<C> => ({
  state: "found",
  details: {
    ...fetchedDetails(book, found),
    isbns: found.isbn13 ? [found.isbn13] : [],
  },
  coverPreviewUrl: found.coverPreviewUrl,
  candidates,
});

/** The file's details, completed by what a catalogue adds to them, if any. */
function filledDetails(
  { book, coverUrl }: Item,
  found: Found | null = null,
): Details {
  const series = book.series ?? found?.series;
  return {
    title: book.title,
    subtitle: null,
    authors: book.authors,
    description: book.description ?? found?.description ?? null,
    pageCount: found?.pageCount ?? null,
    publishedYear: book.publishedYear ?? found?.publishedYear ?? null,
    language: book.language ?? found?.language ?? null,
    ...(series
      ? { seriesName: series.name, seriesPosition: series.position }
      : {}),
    coverUrl: coverUrl ? null : (found?.coverUrl ?? null),
    sources: found?.sources ?? [],
  };
}

/**
 * What the server's lookup means for a row. A match by title and author is the
 * book but maybe another edition, so it only completes the file's details.
 */
export function lookedUp<C extends Found>(
  item: Item,
  { foundBy, match, candidates }: Answer<C>,
): RowLookup<C> {
  if (match && foundBy !== "title_author") return editionOf(item, match, []);
  if (match) {
    return {
      state: "found",
      details: filledDetails(item, match),
      coverPreviewUrl: item.coverUrl ? null : match.coverPreviewUrl,
      candidates,
    };
  }
  const details = filledDetails(item);
  return candidates.length > 0
    ? { state: "unsure", details, candidates }
    : { state: "failed", reason: "notFound", details };
}

/**
 * The edition the user picked from `candidates`, with the lookup of its ISBN,
 * if there is one, which knows more than a search does.
 */
export function picked<C extends Found>(
  item: Item,
  candidate: C,
  full: C | null,
  candidates: C[],
): RowLookup<C> {
  if (!full) return editionOf(item, candidate, candidates);
  const cover = full.coverUrl ? full : candidate;
  return editionOf(
    item,
    {
      ...full,
      description: full.description ?? candidate.description,
      language: full.language ?? candidate.language,
      publishedYear: full.publishedYear ?? candidate.publishedYear,
      coverUrl: cover.coverUrl,
      coverPreviewUrl: cover.coverPreviewUrl,
    },
    candidates,
  );
}

type Match = { book: { id: string }; files: { format: string }[] };

type Proposed<M extends Match> = {
  files: { format: string | null }[];
  matches: M[];
  proposal: "new" | "attach" | "skip";
  bookId: string | null;
  problem: { code: string; message: string } | null;
};

/**
 * The item with the books of the library that a lookup found, which the
 * file's own details did not lead to. As for the server, the first is
 * proposed, unless it has a file of the format.
 */
export function withMatches<M extends Match, T extends Proposed<M>>(
  item: T,
  found: M[],
): T {
  const [best] = found;
  if (!best || item.matches.length > 0) return item;
  const isTaken = best.files.some(({ format }) =>
    item.files.some((file) => file.format === format),
  );
  return {
    ...item,
    matches: found,
    ...(isTaken
      ? {
          proposal: "skip",
          bookId: null,
          problem: {
            code: "format_exists",
            message: "The book already has a file of this format",
          },
        }
      : { proposal: "attach", bookId: best.book.id }),
  };
}

/** So many in a row without an answer mean that the catalogues are away. */
const maxUnreached = 3;

/**
 * Fetches one after another, as the catalogues refuse many requests at once.
 * `fetchOne` tells whether they answered.
 */
export async function fetchEach<T>(
  items: readonly T[],
  fetchOne: (item: T) => Promise<boolean>,
  stopped: () => boolean,
) {
  let unreached = 0;
  for (const item of items) {
    if (stopped() || unreached === maxUnreached) return;
    unreached = (await fetchOne(item)) ? 0 : unreached + 1;
  }
}
