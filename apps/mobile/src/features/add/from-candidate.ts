import type { BookPayload, Candidate } from "../books/add-book-flow.ts";

export const fromCandidate = (candidate: Candidate): BookPayload => ({
  title: candidate.title,
  subtitle: candidate.subtitle,
  authors: candidate.authors,
  description: candidate.description,
  pageCount: candidate.pageCount,
  publishedYear: candidate.publishedYear,
  language: candidate.language,
  genreId: candidate.genreId,
  isbns: candidate.isbn13 ? [candidate.isbn13] : [],
  coverUrl: candidate.coverUrl ?? undefined,
  sources: candidate.sources,
});

type Said = Parameters<typeof fromCandidate>[0];

/** What a card typed by hand starts with in place of a wrong or doubted book. */
export const byHandFrom = (
  candidate:
    | (Omit<
        Said,
        "matches" | "publisher" | "format" | "coverPreviewUrl" | "series"
      > & { series?: { name: string; position: number | null } | null })
    | null,
): Partial<BookPayload> =>
  candidate
    ? {
        ...fromCandidate(candidate as Said),
        ...(candidate.series && {
          seriesName: candidate.series.name,
          seriesPosition: candidate.series.position,
        }),
      }
    : {};
