import { isCertainMatch, isSureMatch, mayBeOtherVolume } from "@hootshelf/core";
import type { Candidate } from "../books/queries";
import { type Details, type FileBook, fetchedDetails } from "./choices";

/** A catalogue's cover, chosen in place of the one the row has. */
type ChosenCover = { url: string; previewUrl: string };

/**
 * What the catalogues made of a row, while the page is open; `details` is what
 * the import is sent.
 */
export type RowLookup<C = Candidate, D = Details> =
  | { state: "fetching" }
  | {
      state: "found";
      /** What led to it; the user picked it from a search. */
      by: "isbn" | "title" | "user";
      details: D;
      /** Null keeps the file's cover. */
      coverPreviewUrl: string | null;
      cover?: ChosenCover;
      /** The edition whose work's covers there are to choose from. */
      coverIsbn: string | null;
      /** What a search found, to pick another; empty before there was one. */
      candidates: C[];
      /** The book of the file's ISBN, when it fits neither title nor author. */
      otherBook?: string;
    }
  | { state: "unsure"; details: D; candidates: C[]; otherBook?: string }
  | { state: "failed"; reason: "notFound"; details: D }
  | { state: "failed"; reason: "unavailable" };

/** What the import is sent for the row; null leaves the lookup to the server. */
export function detailsOf<D extends { coverUrl: string | null }>(
  lookup: RowLookup<unknown, D>,
): D | null {
  if (!("details" in lookup)) return null;
  return lookup.state === "found" && lookup.cover
    ? { ...lookup.details, coverUrl: lookup.cover.url }
    : lookup.details;
}

/** The row with the cover the user chose; without one, back to its own. */
export const withCover = <C>(
  lookup: RowLookup<C>,
  cover: ChosenCover | undefined,
): RowLookup<C> => (lookup.state === "found" ? { ...lookup, cover } : lookup);

type Found = Parameters<typeof fetchedDetails>[1] & {
  isbn13: string | null;
  coverPreviewUrl: string | null;
};

type Item = { book: FileBook; coverUrl: string | null };

/** The server's lookup of a row. */
export type Answer<C> = {
  foundBy: "isbn" | "printed_isbn" | "title_author" | null;
  match: C | null;
  candidates: C[];
  doubtfulIsbns: { isbn: string; title: string }[];
};

/**
 * An edition of the book by which to look for its covers: only Open Library
 * knows those of a work's other editions, so one that it has comes first.
 */
function coverIsbnOf<C extends Found>(found: C, candidates: C[]) {
  const editions = [
    found,
    ...candidates.filter((other) => isSureMatch(found, other)),
  ].filter(({ isbn13 }) => isbn13);
  const known = editions.find(({ sources }) => sources.includes("openlibrary"));
  return (known ?? editions[0])?.isbn13 ?? null;
}

/** An edition that is certainly the book's, whose details replace the file's. */
const editionOf = <C extends Found>(
  { book }: Item,
  by: "isbn" | "user",
  found: C,
  candidates: C[],
): RowLookup<C> => ({
  state: "found",
  by,
  details: {
    ...fetchedDetails(book, found),
    isbns: [
      ...new Set([
        // What the user picks may be there to put a wrong ISBN right.
        ...(by === "isbn" ? book.isbns : []),
        ...(found.isbn13 ? [found.isbn13] : []),
      ]),
    ],
  },
  coverPreviewUrl: found.coverPreviewUrl,
  coverIsbn: coverIsbnOf(found, candidates),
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
    genreId: book.genreId ?? found?.genreId ?? null,
    ...(series
      ? { seriesName: series.name, seriesPosition: series.position }
      : {}),
    coverUrl: coverUrl ? null : (found?.coverUrl ?? null),
    sources: found?.sources ?? [],
  };
}

/**
 * What the server's lookup means for a row. A match by title and author is the
 * book but maybe another edition, so it only completes the file's details. An
 * ISBN that led to another book goes once the right one is found.
 */
export function lookedUp<C extends Found>(
  item: Item,
  { foundBy, match, candidates, doubtfulIsbns }: Answer<C>,
): RowLookup<C> {
  const isbns = item.book.isbns.filter((isbn) =>
    doubtfulIsbns.every((doubtful) => doubtful.isbn !== isbn),
  );
  const otherBook = doubtfulIsbns[0]?.title;
  if (match && foundBy !== "title_author") {
    const book = { ...item.book, isbns };
    return editionOf({ ...item, book }, "isbn", match, []);
  }
  if (match) {
    return {
      state: "found",
      by: "title",
      details: { ...filledDetails(item, match), isbns },
      coverPreviewUrl: item.coverUrl ? null : match.coverPreviewUrl,
      coverIsbn: coverIsbnOf(match, candidates),
      candidates,
      otherBook,
    };
  }
  const details = filledDetails(item);
  return candidates.length > 0
    ? { state: "unsure", details, candidates, otherBook }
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
  if (!full) return editionOf(item, "user", candidate, candidates);
  const cover = full.coverUrl ? full : candidate;
  return editionOf(
    item,
    "user",
    {
      ...full,
      description: full.description ?? candidate.description,
      language: full.language ?? candidate.language,
      publishedYear: full.publishedYear ?? candidate.publishedYear,
      genreId: full.genreId ?? candidate.genreId,
      coverUrl: cover.coverUrl,
      coverPreviewUrl: cover.coverPreviewUrl,
    },
    candidates,
  );
}

type Match = {
  book: { id: string; title: string };
  reason: string;
  files: { format: string }[];
};

export type Proposed<M extends Match> = {
  book: { title: string };
  matches: M[];
  proposal: "new" | "attach" | "skip";
  bookId: string | null;
  problem: { code: string; message: string } | null;
};

/**
 * The item with the books of the library that a lookup found, unless the
 * file's own details led to a certain one. As for the server, the first certain
 * one is proposed, unless it has a file of one of the item's `formats`.
 */
export function withMatches<M extends Match, T extends Proposed<M>>(
  item: T,
  { title, matches: found }: { title: string; matches: M[] },
  formats: (string | null)[],
): T {
  if (
    found.length === 0 ||
    item.matches.some((match) => isCertainMatch(item.book.title, match))
  ) {
    return item;
  }
  const matches = [
    ...found,
    ...item.matches.filter(({ book }) =>
      found.every((match) => match.book.id !== book.id),
    ),
  ];
  const best = found.find(
    (match) =>
      isCertainMatch(title, match) &&
      (match.reason === "isbn" ||
        !mayBeOtherVolume(item.book.title, match.book.title)),
  );
  if (!best) return { ...item, matches };
  const isTaken = best.files.some(({ format }) => formats.includes(format));
  return {
    ...item,
    matches,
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
 * `fetchOne` tells whether they answered. Returns whether it gave up.
 */
export async function fetchEach<T>(
  items: Iterable<T>,
  fetchOne: (item: T) => Promise<boolean>,
  stopped: () => boolean,
) {
  let unreached = 0;
  for (const item of items) {
    if (stopped() || unreached === maxUnreached) break;
    unreached = (await fetchOne(item)) ? 0 : unreached + 1;
  }
  return unreached === maxUnreached;
}
