import { normalizeIsbn } from "@hootshelf/core";
import {
  type Candidate,
  candidate,
  fetchFromSource,
  get,
  languageOf,
  type Source,
  yearOf,
} from "./source.ts";

type Book = {
  title?: string;
  subtitle?: string;
  authors?: { name: string }[];
  number_of_pages?: number;
  publish_date?: string;
  publishers?: { name: string }[];
  cover?: { large?: string };
  subjects?: { name: string }[];
};

type Edition = {
  title?: string;
  subtitle?: string;
  isbn?: string[];
  language?: string[];
  publish_date?: string[];
  publisher?: string[];
  cover_i?: number;
};

type Work = {
  title?: string;
  subtitle?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  editions?: { docs?: Edition[] };
};

/**
 * Response of the Books API (`/api/books?bibkeys=ISBN:…&jscmd=data`), keyed
 * by the bibkey; an unknown ISBN gives `{}`.
 */
export type BooksApiResponse = Record<string, Book>;

/**
 * An edition record, as `/isbn/….json` (404 for an unknown ISBN) and a work's
 * `editions.json` give it. It alone has the physical format and the series.
 */
export type EditionRecord = {
  physical_format?: string;
  series?: string[];
  covers?: (number | null)[];
  isbn_13?: string[];
  isbn_10?: string[];
  languages?: { key: string }[];
  publish_date?: string;
};

/**
 * What Open Library says about an ISBN. The Read API
 * (`/api/volumes/brief/isbn/…`) would give both in one request, but for many
 * books it takes longer than a lookup waits, while these two answer at once.
 */
export type IsbnAnswer = { book: Book | undefined; edition: EditionRecord };

const seriesPatterns = [
  /^(.+?)(?:\s*[,;]\s*|\s+)(?:#|no\.?\s*|book\s+|vol(?:ume)?\.?\s*|band\s+|bd\.?\s*)(\d+(?:\.\d+)?)\s*$/i,
  /^(.+?)\s*\(\s*(?:#|no\.?\s*|book\s+|vol(?:ume)?\.?\s*|band\s+|bd\.?\s*)?(\d+(?:\.\d+)?)\s*\)\s*$/i,
  /^(.+?)\s*;\s*(\d+(?:\.\d+)?)\s*$/,
  /^(.+?)\s+(\d+(?:\.\d+)?)$/,
];

/** Extracts a series name and optional position from Open Library's `series` array. */
export function parseSeries(
  entries: string[] | undefined,
): { name: string; position: number | null } | null {
  const first = entries
    ?.map((entry) => entry.replace(/\s+/g, " ").trim())
    .find(Boolean);
  if (!first) return null;
  for (const pattern of seriesPatterns) {
    const match = pattern.exec(first);
    if (!match) continue;
    const name = match[1]?.replace(/[,;:\-–—\s]+$/, "").trim();
    const position = Number(match[2]);
    if (name && Number.isFinite(position)) {
      return { name, position };
    }
  }
  return { name: first, position: null };
}

// Open Library records "no cover" as the id -1 and still builds a URL from it.
const hasCover = (id: number | undefined): id is number => !!id && id > 0;
const coverIdOf = (url: string | undefined) =>
  Number(/\/b\/id\/(-?\d+)-/.exec(url ?? "")?.[1]);

export function parseBook(
  { book, edition }: IsbnAnswer,
  isbn13: string,
): Candidate | null {
  if (!book?.title) return null;
  const binding = edition.physical_format;
  return candidate("openlibrary", book.title, {
    isbn13,
    subtitle: book.subtitle,
    authors: book.authors?.map((a) => a.name),
    pageCount: book.number_of_pages,
    publishedYear: yearOf(book.publish_date),
    publisher: book.publishers?.[0]?.name,
    coverUrl: hasCover(coverIdOf(book.cover?.large)) ? book.cover?.large : null,
    categories: book.subjects?.map((subject) => subject.name),
    bindings: binding ? [binding] : [],
    series: parseSeries(edition.series),
  });
}

export type EditionCover = {
  coverUrl: string;
  isbns: string[];
  publishedYear: number | null;
  language: string | null;
};

/** The covers of a work's editions, as its `editions.json` lists them. */
export function parseEditionCovers(
  json: { entries?: EditionRecord[] },
  coversUrl: string,
): EditionCover[] {
  return (json.entries ?? []).flatMap((edition) =>
    (edition.covers ?? [])
      .filter((id) => hasCover(id ?? undefined))
      .map((id) => ({
        coverUrl: `${coversUrl}/b/id/${id}-L.jpg`,
        isbns: [...(edition.isbn_13 ?? []), ...(edition.isbn_10 ?? [])].flatMap(
          (isbn) => normalizeIsbn(isbn) ?? [],
        ),
        publishedYear: yearOf(edition.publish_date),
        language: languageOf(edition.languages?.[0]?.key.split("/").pop()),
      })),
  );
}

/** Response of the Search API; each work carries its best-matching edition. */
export function parseSearch(
  json: { docs?: Work[] },
  coversUrl = "https://covers.openlibrary.org",
): Candidate[] {
  const coverUrl = (id: number | undefined) =>
    hasCover(id) ? `${coversUrl}/b/id/${id}-L.jpg` : null;
  return (json.docs ?? []).flatMap((work) => {
    const edition = work.editions?.docs?.[0];
    const title = edition?.title ?? work.title;
    if (!title) return [];
    const isbns = (edition?.isbn ?? []).map(normalizeIsbn);
    return [
      candidate("openlibrary", title, {
        isbn13: isbns.find((isbn) => isbn !== null),
        subtitle: edition?.subtitle ?? work.subtitle,
        authors: work.author_name,
        publishedYear: yearOf(
          edition?.publish_date?.[0] ?? work.first_publish_year,
        ),
        publisher: edition?.publisher?.[0],
        language: languageOf(edition?.language?.[0]),
        coverUrl: coverUrl(edition?.cover_i ?? work.cover_i),
      }),
    ];
  });
}

const searchFields = [
  // Without it, every work comes with an empty list of editions.
  "key",
  "title",
  "subtitle",
  "author_name",
  "first_publish_year",
  "cover_i",
  "editions",
  "editions.title",
  "editions.subtitle",
  "editions.isbn",
  "editions.language",
  "editions.publish_date",
  "editions.publisher",
  "editions.cover_i",
].join(",");

/**
 * The edition record, which only adds the binding and the series: a lookup
 * goes on without it when it is missing or cannot be had.
 */
async function editionOf(url: URL): Promise<EditionRecord> {
  try {
    const res = await fetchFromSource(url);
    if (!res.ok) {
      await res.body?.cancel();
      return {};
    }
    return (await res.json()) as EditionRecord;
  } catch (error) {
    console.warn(
      `Open Library edition record not read: ${(error as Error).message}`,
    );
    return {};
  }
}

export function openLibrary(
  baseUrl: string,
  coversUrl: string,
): Source & {
  otherEditionCover: (isbn13: string) => Promise<string | null>;
  editionCovers: (isbn13: string) => Promise<EditionCover[]>;
} {
  return {
    name: "openlibrary",
    async byIsbn(isbn13) {
      const bibkey = `ISBN:${isbn13}`;
      const booksUrl = new URL(`${baseUrl}/api/books`);
      booksUrl.search = new URLSearchParams({
        bibkeys: bibkey,
        jscmd: "data",
        format: "json",
      }).toString();
      const [books, edition] = await Promise.all([
        get(booksUrl).then((res) => res.json() as Promise<BooksApiResponse>),
        editionOf(new URL(`${baseUrl}/isbn/${isbn13}.json`)),
      ]);
      return parseBook({ book: books[bibkey], edition }, isbn13);
    },
    async search(query) {
      const url = new URL(`${baseUrl}/search.json`);
      url.search = new URLSearchParams({
        q: query,
        limit: "10",
        fields: searchFields,
      }).toString();
      return parseSearch(await (await get(url)).json(), coversUrl);
    },
    /**
     * The cover of the work the ISBN belongs to. An edition record often has
     * none while another edition of the same work does.
     */
    async otherEditionCover(isbn13) {
      const url = new URL(`${baseUrl}/search.json`);
      url.search = new URLSearchParams({
        q: `isbn:${isbn13}`,
        fields: "cover_i",
        limit: "1",
      }).toString();
      const json: { docs?: Work[] } = await (await get(url)).json();
      const id = json.docs?.[0]?.cover_i;
      return hasCover(id) ? `${coversUrl}/b/id/${id}-L.jpg` : null;
    },
    /** The covers of all editions of the work the ISBN belongs to. */
    async editionCovers(isbn13) {
      const url = new URL(`${baseUrl}/search.json`);
      url.search = new URLSearchParams({
        q: `isbn:${isbn13}`,
        fields: "key",
        limit: "1",
      }).toString();
      const json: { docs?: { key?: string }[] } = await (await get(url)).json();
      const key = json.docs?.[0]?.key;
      if (!key) return [];
      const editions = new URL(`${baseUrl}${key}/editions.json?limit=200`);
      return parseEditionCovers(await (await get(editions)).json(), coversUrl);
    },
  };
}
