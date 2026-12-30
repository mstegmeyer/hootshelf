import type { Answer, RowLookup } from "./lookups";
import type { AudiobookItem } from "./queries";

type Gap = AudiobookItem["gaps"][number];

/** What a catalogue adds to what an audiobook's files say, as the import is sent it. */
export type Fills = {
  authors: string[];
  description: string | null;
  genreId: string | null;
  publishedYear: number | null;
  coverUrl: string | null;
  sources: ("openlibrary" | "googlebooks" | "dnb" | "bnf" | "bne" | "epub")[];
};

type Found = Fills & { coverPreviewUrl: string | null };

type Item = { gaps: Gap[]; coverUrl: string | null };

/** Sent when nothing was found, so that the server does not ask once more. */
const nothing: Fills = {
  authors: [],
  description: null,
  genreId: null,
  publishedYear: null,
  coverUrl: null,
  sources: [],
};

const fillsOf = (found: Fills): Fills => ({
  authors: found.authors,
  description: found.description,
  genreId: found.genreId,
  publishedYear: found.publishedYear,
  coverUrl: found.coverUrl,
  sources: found.sources,
});

const isFilled: Record<Gap, (fills: Fills) => boolean> = {
  authors: ({ authors }) => authors.length > 0,
  description: ({ description }) => description !== null,
  genre: ({ genreId }) => genreId !== null,
  publishedYear: ({ publishedYear }) => publishedYear !== null,
  cover: ({ coverUrl }) => coverUrl !== null,
};

/** What is missing still, with what a lookup found. */
export const gapsLeft = (gaps: Gap[], fills: Fills = nothing) =>
  gaps.filter((gap) => !isFilled[gap](fills));

const foundIn = <C extends Found>(
  item: Item,
  by: "isbn" | "title" | "user",
  found: Found,
  candidates: C[],
): RowLookup<C, Fills> => ({
  state: "found",
  by,
  details: fillsOf(found),
  coverPreviewUrl: item.coverUrl ? null : found.coverPreviewUrl,
  // Its files' cover stays, so there is none to choose.
  coverIsbn: null,
  candidates,
});

/**
 * What the server's lookup means for a row. Even the book of its ISBN may be a
 * printed edition, so it only fills the gaps.
 */
export function audiobookLookedUp<C extends Found>(
  item: Item,
  { foundBy, match, candidates }: Answer<C>,
): RowLookup<C, Fills> {
  if (match) {
    const by = foundBy === "title_author" ? "title" : "isbn";
    return foundIn(item, by, match, candidates);
  }
  return candidates.length > 0
    ? { state: "unsure", details: nothing, candidates }
    : { state: "failed", reason: "notFound", details: nothing };
}

/** The edition the user picked, with the lookup of its ISBN, if there is one. */
export function audiobookPicked<C extends Found>(
  item: Item,
  candidate: C,
  full: C | null,
  candidates: C[],
): RowLookup<C, Fills> {
  if (!full) return foundIn(item, "user", candidate, candidates);
  const cover = full.coverUrl ? full : candidate;
  return foundIn(
    item,
    "user",
    {
      authors: full.authors.length > 0 ? full.authors : candidate.authors,
      description: full.description ?? candidate.description,
      genreId: full.genreId ?? candidate.genreId,
      publishedYear: full.publishedYear ?? candidate.publishedYear,
      coverUrl: cover.coverUrl,
      coverPreviewUrl: cover.coverPreviewUrl,
      sources: full.sources,
    },
    candidates,
  );
}
