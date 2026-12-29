import { clock, fromParts } from "@hootshelf/core";
import { builtInGenreNameEn } from "@hootshelf/locales/built-in-genres";
import type { InferResponseType } from "hono/client";
import { bookLimits, cut } from "../books/limits.ts";
import type { Api } from "./api.ts";

export type LibraryItem = InferResponseType<
  Api["books"]["$get"],
  200
>["items"][number];
export type KnownBook = InferResponseType<
  Api["books"]["known"]["$get"],
  200
>["items"][number];
export type MyReading = InferResponseType<
  Api["reading"]["books"][":bookId"]["$get"],
  200
>;

export const genreName = (genre: { key: string | null; name: string | null }) =>
  genre.name ?? builtInGenreNameEn(genre.key ?? "");

export const placeName = (path: string[]) => path.join(" > ") || undefined;

export type Copy = InferResponseType<
  Api["books"][":id"]["$get"],
  200
>["copies"][number];

export const copyLine = (copy: Copy) => ({
  id: copy.id,
  format: copy.format ?? undefined,
  place: copy.location ? placeName(copy.location.path) : undefined,
  note: copy.note ?? undefined,
});

type Series = { name: string; position: number | null };

export const seriesLine = ({ name, position }: Series) => ({
  name,
  position: position ?? undefined,
});

/** Whom a book is borrowed from, by the open loan. */
export const borrowedFrom = (loan: {
  contact: { name: string };
  startedOn: string;
  dueOn: string | null;
}) => ({
  name: loan.contact.name,
  since: loan.startedOn,
  dueOn: loan.dueOn ?? undefined,
});

/** Whether the household owns the book, on paper or as a file. */
export const isOwned = (book: { copies: unknown[]; files: unknown[] }) =>
  book.copies.length + book.files.length > 0;

/** A book of the library in a list. What it does not have is left out. */
export function bookLine(item: LibraryItem) {
  const { series, reading } = item;
  return {
    id: item.id,
    title: item.title,
    authors: item.authors,
    series: series ? seriesLine(series) : undefined,
    genre: item.genre ? genreName(item.genre) : undefined,
    language: item.language ?? undefined,
    isbns: item.isbns.length ? item.isbns : undefined,
    cover: item.coverUrl !== null || undefined,
    formats: [
      item.copyCount > 0 && "print",
      item.ebook && "ebook",
      item.audiobook && "audiobook",
    ].filter(Boolean),
    copies: item.copyCount > 1 ? item.copyCount : undefined,
    place: placeName(item.locationPath),
    lentTo: item.lentTo ?? undefined,
    reading: reading
      ? {
          status: reading.status,
          percent: reading.progress ?? undefined,
        }
      : undefined,
    pageCount: item.pageCount ?? undefined,
    length: item.duration ? clock(item.duration) : undefined,
  };
}

/** A book the household knows of, in the library or not. */
export function knownLine(item: KnownBook) {
  const { borrowed, reading } = item;
  return {
    id: item.book.id,
    title: item.book.title,
    authors: item.book.authors,
    match: item.match,
    inLibrary: item.inLibrary,
    borrowedFrom: borrowed
      ? { name: borrowed.contactName, since: borrowed.startedOn }
      : undefined,
    reading: reading ? { status: reading.status } : undefined,
  };
}

/** The person's own reading of a book. */
export function readingShape({ current, earlier, onWishlist }: MyReading) {
  const readThrough = (r: MyReading["earlier"][number]) => ({
    status: r.status,
    startedOn: r.startedOn ?? undefined,
    endedOn: r.endedOn ?? undefined,
    rating: r.rating ?? undefined,
    note: r.note ?? undefined,
    format: r.format ?? undefined,
  });
  return {
    ...(current ? readThrough(current) : { status: "none" }),
    page: current?.page ?? undefined,
    time: current?.time != null ? clock(current.time) : undefined,
    earlier: earlier.length ? earlier.map(readThrough) : undefined,
    onWishlist: onWishlist || undefined,
  };
}

/** A long text from a catalogue or a file, kept apart from the facts. */
export function outside(text: string | null, max = Number.POSITIVE_INFINITY) {
  if (!text) return undefined;
  return {
    description: text.length > max ? `${text.slice(0, max - 1)}…` : text,
  };
}

/** A catalogue's words about a book, within the limits of `POST /books`. */
export const cutWords = (found: {
  title: string;
  subtitle: string | null;
  authors: string[];
  language: string | null;
}) => ({
  title: cut(found.title, bookLimits.title),
  subtitle: cut(found.subtitle, bookLimits.subtitle),
  authors: found.authors
    .flatMap((author) => cut(author, bookLimits.authors.length) ?? [])
    .slice(0, bookLimits.authors.count),
  language: cut(found.language, bookLimits.language),
});

/** `h:mm` or `h:mm:ss` in milliseconds; null for anything else. */
export function parseTime(text: string) {
  const parts = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(text.trim());
  if (!parts) return null;
  const [, hours = "", minutes = "", seconds = ""] = parts;
  return fromParts({ hours, minutes, seconds });
}
