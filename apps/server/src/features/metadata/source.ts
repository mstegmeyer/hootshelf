import { version } from "../../config.ts";

// "epub" is the e-book file itself, when its metadata was read.
export const sourceNames = [
  "openlibrary",
  "googlebooks",
  "dnb",
  "bnf",
  "bne",
  "epub",
] as const;
export type SourceName = (typeof sourceNames)[number];

export type Candidate = {
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  authors: string[];
  description: string | null;
  pageCount: number | null;
  publishedYear: number | null;
  publisher: string | null;
  language: string | null;
  coverUrl: string | null;
  sources: SourceName[];
  /** Subjects, genre terms and keywords; what the genre is guessed from. */
  categories: string[];
  /** What the sources state about the edition's binding. */
  bindings: string[];
  /** The series the edition belongs to, if a source states one. */
  series: { name: string; position: number | null } | null;
};

export type Source = {
  name: SourceName;
  byIsbn: (isbn13: string) => Promise<Candidate | null>;
  /** Missing when the catalogue is asked by ISBN only. */
  search?: (query: string) => Promise<Candidate[]>;
};

export const userAgent = `Hootshelf/${version}`;
export const timeoutMs = 5000;

export class HttpStatusError extends Error {
  readonly status: number;

  constructor(host: string, status: number) {
    super(`${host} answered ${status}`);
    this.status = status;
  }
}

/** The pause before asking a source again. */
const retryDelayMs = 500;

/** An answer that may be different a moment later. */
const mayPass = (status: number) =>
  status === 408 || status === 429 || status >= 500;

const pause = () => new Promise((resolve) => setTimeout(resolve, retryDelayMs));

/**
 * Fetches from a catalogue or its image host. They, Open Library above all,
 * now and then stall for half a minute or refuse for a moment, while the next
 * request answers at once; so a timeout, a network error, or a 408, 429 or
 * 5xx is asked once more after a short pause.
 */
export async function fetchFromSource(url: URL, init: RequestInit = {}) {
  const ask = () =>
    fetch(url, {
      ...init,
      headers: { "user-agent": userAgent },
      signal: AbortSignal.timeout(timeoutMs),
    });
  let res: Response;
  try {
    res = await ask();
  } catch {
    await pause();
    return ask();
  }
  if (!mayPass(res.status)) return res;
  await res.body?.cancel();
  await pause();
  return ask();
}

/** Asks a source, as `fetchFromSource` does; anything but a 2xx throws. */
export async function get(url: URL) {
  const res = await fetchFromSource(url);
  // Only the host: the query may carry an API key.
  if (!res.ok) throw new HttpStatusError(url.host, res.status);
  return res;
}

type Fields = Partial<Omit<Candidate, "title" | "sources">>;

export function candidate(
  source: SourceName,
  title: string,
  fields: Fields,
): Candidate {
  return {
    isbn13: fields.isbn13 ?? null,
    title,
    subtitle: fields.subtitle || null,
    authors: fields.authors ?? [],
    description: fields.description || null,
    pageCount: fields.pageCount || null,
    publishedYear: fields.publishedYear ?? null,
    publisher: fields.publisher || null,
    language: fields.language ?? null,
    coverUrl: fields.coverUrl ?? null,
    sources: [source],
    categories: fields.categories ?? [],
    bindings: fields.bindings ?? [],
    series: fields.series ?? null,
  };
}

export function yearOf(date: string | number | undefined) {
  const match = /\d{4}/.exec(String(date ?? ""));
  return match ? Number(match[0]) : null;
}

/** BCP 47 language from ISO 639-1 or 639-2 codes ("ger" and "deu" become "de"). */
export function languageOf(code: string | undefined) {
  try {
    return code ? new Intl.Locale(code).language : null;
  } catch {
    return null;
  }
}
