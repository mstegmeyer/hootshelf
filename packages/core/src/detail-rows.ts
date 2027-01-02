/**
 * The details of a book that are changed on its page, each on its own, in the
 * order both apps list them: first what every edition has, then this one's.
 */
export type DetailKey =
  | "title"
  | "subtitle"
  | "authors"
  | "narrators"
  | "sortAs"
  | "series"
  | "seriesPosition"
  | "genreId"
  | "description"
  | "pageCount"
  | "duration"
  | "publishedYear"
  | "language"
  | "isbns";

export type DetailKind =
  | "text"
  | "multiline"
  | "names"
  | "isbns"
  | "number"
  | "year"
  | "position"
  | "series"
  | "genre"
  | "language"
  | "length";

export type DetailBook = {
  title: string;
  subtitle: string | null;
  authors: string[];
  /** Missing from a server before narrators. */
  narrators?: string[];
  sortAs: string;
  series: { name: string; position: number | null } | null;
  genre: { id: string } | null;
  description: string | null;
  pageCount: number | null;
  duration: number | null;
  publishedYear: number | null;
  language: string | null;
  isbns: string[];
  files: { format: string }[];
};

export type DetailRow = {
  group: "work" | "edition";
  key: DetailKey;
  kind: DetailKind;
  /** A genre by its id, a series by its name. */
  value: string | string[] | number | null;
  /** Not to be changed here. */
  fixed?: true;
};

export function detailRows(book: DetailBook): DetailRow[] {
  const audiobook = book.files.some((file) => file.format === "audio");
  const narrators = book.narrators ?? [];
  const work = (
    key: DetailKey,
    kind: DetailKind,
    value: DetailRow["value"],
  ): DetailRow => ({ group: "work", key, kind, value });
  const edition = (
    key: DetailKey,
    kind: DetailKind,
    value: DetailRow["value"],
  ): DetailRow => ({ group: "edition", key, kind, value });

  return [
    work("title", "text", book.title),
    work("subtitle", "text", book.subtitle),
    work("authors", "names", book.authors),
    ...(audiobook || narrators.length > 0
      ? [work("narrators", "names", narrators)]
      : []),
    work("sortAs", "text", book.sortAs),
    work("series", "series", book.series?.name ?? null),
    ...(book.series
      ? [work("seriesPosition", "position", book.series.position)]
      : []),
    work("genreId", "genre", book.genre?.id ?? null),
    work("description", "multiline", book.description),
    edition("pageCount", "number", book.pageCount),
    // One that is listened to elsewhere has a length of its own.
    ...(audiobook || book.duration !== null
      ? [
          {
            ...edition("duration", "length", book.duration),
            ...(audiobook && { fixed: true as const }),
          },
        ]
      : []),
    edition("publishedYear", "year", book.publishedYear),
    edition("language", "language", book.language),
    edition("isbns", "isbns", book.isbns),
  ];
}
