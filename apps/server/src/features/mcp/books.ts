import { fold } from "@hootshelf/core";
import { builtInGenreNamesOf } from "@hootshelf/locales/built-in-genres";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { bookLimits, cut } from "../books/limits.ts";
import { BookFields } from "../books/routes.ts";
import { type Api, Refusal, unwrap } from "./api.ts";
import {
  copyLine,
  cutWords,
  genreName,
  type KnownBook,
  knownLine,
  seriesLine,
} from "./shapes.ts";

/** What the tools that find, add and edit books share. */

export type Candidate = InferResponseType<
  Api["metadata"]["isbn"][":isbn"]["$get"],
  200
>;

export async function genreId(api: Api, name: string) {
  const { items } = await unwrap(api.genres.$get());
  const wanted = fold(name);
  const found = items.find((genre) =>
    [genre.name ?? builtInGenreNamesOf(genre.key ?? ""), genre.key ?? []]
      .flat()
      .some((known) => fold(known) === wanted),
  );
  if (found) return found.id;
  throw new Refusal(
    "unknown_genre",
    `No genre is named ${JSON.stringify(name)}`,
    {
      genres: items.map(genreName),
    },
  );
}

export const dayNeeded = () =>
  new Refusal(
    "day_needed",
    "Nothing was changed: give day, YYYY-MM-DD in the person's own calendar. Ask them; never guess it",
  );

export const noIsbn = () =>
  new Refusal(
    "cover_not_found",
    "Nothing was changed: the book has no ISBN to look a cover up by. look_up_covers searches by title for covers to choose from. Or add the ISBN with edit_book first, or send an image with set_cover and from: file",
  );

/** The book that has this ISBN, if one does. */
export async function withIsbn(api: Api, isbn: string) {
  const { items } = await unwrap(api.books.known.$get({ query: { isbn } }));
  return items.find((item) => item.match === "isbn");
}

/** What the household has of the book: printed copies and files. */
export const holdings = ({ copies, files }: KnownBook) => ({
  copies: copies.length ? copies.map(copyLine) : undefined,
  files: files.length ? files.map((file) => file.format) : undefined,
});

export const bookWith = (item: KnownBook) => ({
  ...knownLine(item),
  ...holdings(item),
});

/** Books that may be this one: the same title and first author. */
export async function sameBooks(
  api: Api,
  title: string,
  authors: string[],
  subtitle: string | undefined,
) {
  type Query = { q: string } | { title: string; subtitle?: string };
  const known = async (query: Query) =>
    (await unwrap(api.books.known.$get({ query }))).items;
  const matched = await known({ title, subtitle, author: authors } as Query);
  // The first author is part of that match, so a book typed in without one, or
  // a call without one, needs the title alone.
  const byTitle = authors.length
    ? await known({ title, subtitle })
    : (await known({ q: title })).filter(
        (item) => fold(item.book.title) === fold(title),
      );
  const ids = new Set(matched.map((item) => item.book.id));
  return [...matched, ...byTitle.filter((item) => !ids.has(item.book.id))];
}

export async function lookUp(api: Api, isbn: string): Promise<Candidate> {
  try {
    return await unwrap(api.metadata.isbn[":isbn"].$get({ param: { isbn } }));
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const advice = {
      metadata_not_found:
        "No catalogue knows this ISBN. Nothing was changed. Ask the person for the title and authors and call again with them and the isbn",
      metadata_unavailable:
        "The catalogues did not answer. Nothing was changed. Either try again later, or ask the person for the title and authors and call again with them and the isbn",
    }[error.code];
    if (!advice) throw error;
    throw new Refusal(error.code, advice);
  }
}

/** A catalogue's value, left out when a book does not take it. */
const within = <T>(field: z.ZodType, value: T | null | undefined) =>
  value != null && field.safeParse(value).success ? value : undefined;

/**
 * A catalogue's result as a book, as the web app's `fromCandidate` takes it,
 * within the limits of `POST /books`: what is beyond them was never sent by
 * the person, who could not change it.
 */
export function fromCandidate(candidate: Candidate) {
  const { series } = candidate;
  return {
    ...cutWords(candidate),
    description: cut(candidate.description, bookLimits.description),
    pageCount: within(BookFields.shape.pageCount, candidate.pageCount),
    publishedYear: within(
      BookFields.shape.publishedYear,
      candidate.publishedYear,
    ),
    genreId: candidate.genreId,
    // A series the library lacks would be created, so it is left out.
    ...(series?.id
      ? {
          seriesId: series.id,
          seriesPosition: within(
            BookFields.shape.seriesPosition,
            series.position,
          ),
        }
      : {}),
    coverUrl: within(z.url().max(2000), candidate.coverUrl),
    sources: candidate.sources,
  };
}

export const seriesInput = z
  .strictObject({
    name: BookFields.shape.seriesName.unwrap(),
    position: BookFields.shape.seriesPosition.describe(
      "The book's number in it, such as 2 or 1.5",
    ),
  })
  .describe(
    "The series it belongs to, matched ignoring case and accents. One the library lacks is created, and only the person can delete it, in the web app: check list_series first",
  );

/** The fields of a book for a series by its name, in place of any other. */
export const namedSeries = ({
  name,
  position,
}: z.infer<typeof seriesInput>) => ({
  seriesId: undefined,
  seriesName: name,
  seriesPosition: position ?? null,
});

export async function isNewSeries(api: Api, name: string) {
  const { items } = await unwrap(api.series.$get());
  return !items.some((series) => fold(series.name) === fold(name));
}

type Given = {
  title?: string;
  subtitle?: string;
  authors?: string[];
  pageCount?: number;
  publishedYear?: number;
  language?: string;
  series?: object;
};

/**
 * What was saved that the person did not give and so came from the catalogue or
 * a file.
 */
export function takenFrom(
  created: InferResponseType<Api["books"]["$post"], 201>,
  given: Given,
) {
  const { series } = created;
  return {
    title: given.title ? undefined : created.title,
    authors: given.authors ? undefined : created.authors,
    subtitle: given.subtitle ? undefined : (created.subtitle ?? undefined),
    publishedYear: given.publishedYear
      ? undefined
      : (created.publishedYear ?? undefined),
    pageCount: given.pageCount ? undefined : (created.pageCount ?? undefined),
    language: given.language ? undefined : (created.language ?? undefined),
    genre: created.genre ? genreName(created.genre) : undefined,
    series: series && !given.series ? seriesLine(series) : undefined,
    cover: created.coverUrl !== null,
    description: created.description !== null,
  };
}

/** A series that the library lacks, as a catalogue or a file names it. */
export const unknownSeries = (series: Candidate["series"] | undefined) =>
  series && !series.id
    ? {
        series: {
          name: cut(series.name, bookLimits.seriesName),
          position: series.position ?? undefined,
        },
      }
    : undefined;
