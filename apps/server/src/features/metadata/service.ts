import {
  type CatalogueId,
  type Catalogues,
  catalogueIds,
} from "../../config.ts";
import { bne } from "./bne.ts";
import { bnf } from "./bnf.ts";
import { dnb } from "./dnb.ts";
import { googleBooks } from "./google-books.ts";
import { openLibrary } from "./open-library.ts";
import { type Candidate, type Source, timeoutMs, userAgent } from "./source.ts";

const maxResults = 10;
const maxCoverBytes = 5 * 1024 * 1024;
const maxRedirects = 3;
const coverTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
// Where the sources' cover URLs point; Open Library redirects to archive.org.
const imageHosts = [
  "covers.openlibrary.org",
  "archive.org",
  "books.google.com",
];

/** How the ISBNs of a national catalogue's own country or language start. */
const ownIsbns: Partial<Record<CatalogueId, string[]>> = {
  dnb: ["9783"],
  bnf: ["9782", "97910"],
  bne: ["97884", "97913"],
};

/** Not asked for other ISBNs, to spare every other lookup the request. */
const onlyOwnIsbns: CatalogueId[] = ["bnf", "bne"];

const isOwnIsbn = (id: CatalogueId, isbn13: string) =>
  ownIsbns[id]?.some((start) => isbn13.startsWith(start)) ?? false;

/** A catalogue as a source, or null for Google Books without a key. */
export function sourceOf(
  id: CatalogueId,
  catalogues: Catalogues,
): Source | null {
  switch (id) {
    case "openlibrary":
      return openLibrary(catalogues.openLibrary, catalogues.openLibraryCovers);
    case "googlebooks":
      return catalogues.googleBooksApiKey
        ? googleBooks(catalogues.googleBooks, catalogues.googleBooksApiKey)
        : null;
    case "dnb":
      return dnb(catalogues.dnb, catalogues.dnbCovers);
    case "bnf":
      return bnf(catalogues.bnf);
    case "bne":
      return bne(catalogues.bne);
  }
}

export const isOn = (id: CatalogueId, catalogues: Catalogues) =>
  catalogues.enabled?.[id] ?? true;

const enabledSources = (ids: readonly CatalogueId[], catalogues: Catalogues) =>
  ids
    .filter((id) => isOn(id, catalogues))
    .flatMap((id) => sourceOf(id, catalogues) ?? []);

export function sourcesForIsbn(catalogues: Catalogues, isbn13: string) {
  const ids = (catalogues.order ?? catalogueIds).filter(
    (id) => !onlyOwnIsbns.includes(id) || isOwnIsbn(id, isbn13),
  );
  if (!(catalogues.dnbFirstForGerman ?? true)) {
    return enabledSources(ids, catalogues);
  }
  const isNational = (id: CatalogueId) => isOwnIsbn(id, isbn13);
  return enabledSources(
    [...ids.filter(isNational), ...ids.filter((id) => !isNational(id))],
    catalogues,
  );
}

export async function askAll<T>(
  list: Source[],
  ask: (source: Source) => Promise<T>,
) {
  const settled = await Promise.allSettled(list.map(ask));
  settled.forEach((result, i) => {
    if (result.status === "rejected") {
      const reason = result.reason as Error;
      console.warn(
        `Metadata source ${list[i]?.name} failed: ${reason.message}`,
      );
    }
  });
  return {
    anyFailed: settled.some((result) => result.status === "rejected"),
    answers: settled.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    ),
  };
}

/**
 * Fills the fields `base` lacks from `extra`; the categories and binding
 * statements of both count.
 */
export function merge(base: Candidate, extra: Candidate): Candidate {
  const signals = {
    categories: [...base.categories, ...extra.categories],
    bindings: [...base.bindings, ...extra.bindings],
  };
  const merged: Omit<Candidate, keyof typeof signals> = {
    isbn13: base.isbn13 ?? extra.isbn13,
    title: base.title,
    subtitle: base.subtitle ?? extra.subtitle,
    authors: base.authors.length ? base.authors : extra.authors,
    description: base.description ?? extra.description,
    pageCount: base.pageCount ?? extra.pageCount,
    publishedYear: base.publishedYear ?? extra.publishedYear,
    publisher: base.publisher ?? extra.publisher,
    language: base.language ?? extra.language,
    coverUrl: base.coverUrl ?? extra.coverUrl,
    series: base.series ?? extra.series,
    sources: base.sources,
  };
  const contributed = (Object.keys(merged) as (keyof typeof merged)[]).some(
    (key) => merged[key] !== base[key],
  );
  return contributed
    ? { ...merged, ...signals, sources: [...base.sources, ...extra.sources] }
    : { ...merged, ...signals };
}

export async function lookupIsbn(
  catalogues: Catalogues,
  isbn13: string,
): Promise<Candidate | "not_found" | "unavailable"> {
  const { anyFailed, answers } = await askAll(
    sourcesForIsbn(catalogues, isbn13),
    (source) => source.byIsbn(isbn13),
  );
  const found = answers.filter((answer) => answer !== null);
  const [base, ...rest] = found;
  // A source that did not answer might know the book, so it is not "not found".
  if (!base) return anyFailed ? "unavailable" : "not_found";
  const merged = rest.reduce(merge, base);
  if (merged.coverUrl || !isOn("openlibrary", catalogues)) return merged;
  // Asked only now, so that lookups that already have a cover cost nothing extra.
  const ol = openLibrary(catalogues.openLibrary, catalogues.openLibraryCovers);
  try {
    const coverUrl = await ol.otherEditionCover(isbn13);
    if (!coverUrl) return merged;
    const sources = new Set([...merged.sources, ol.name]);
    return { ...merged, coverUrl, sources: [...sources] };
  } catch (error) {
    console.warn(
      `Metadata source openlibrary failed: ${(error as Error).message}`,
    );
    return merged;
  }
}

export async function searchBooks(
  catalogues: Catalogues,
  query: string,
): Promise<Candidate[] | "unavailable"> {
  const searchable = enabledSources(
    catalogues.order ?? catalogueIds,
    catalogues,
  ).filter((source) => source.search);
  const { anyFailed, answers } = await askAll(
    searchable,
    async (source) => (await source.search?.(query)) ?? [],
  );
  if (anyFailed && answers.every((list) => list.length === 0)) {
    return "unavailable";
  }

  // Interleaved so that one source cannot fill the whole list.
  const interleaved = Array.from(
    { length: Math.max(0, ...answers.map((list) => list.length)) },
    (_, i) => answers.flatMap((list) => list[i] ?? []),
  ).flat();

  const results: Candidate[] = [];
  const indexByIsbn = new Map<string, number>();
  for (const found of interleaved) {
    const index = found.isbn13 ? indexByIsbn.get(found.isbn13) : undefined;
    const existing = index === undefined ? undefined : results[index];
    if (index !== undefined && existing) {
      results[index] = merge(existing, found);
      continue;
    }
    if (found.isbn13) indexByIsbn.set(found.isbn13, results.length);
    results.push(found);
  }
  return results.slice(0, maxResults);
}

/** The DNB's cover service answers browsers with a bot check. */
export const needsServer = ({ dnbCovers }: Catalogues, coverUrl: string) =>
  !!dnbCovers && coverUrl.startsWith(dnbCovers);

/** The cover as a client can show it before the server has stored it. */
export function previewOf(catalogues: Catalogues, coverUrl: string | null) {
  return coverUrl && needsServer(catalogues, coverUrl)
    ? `/api/v1/metadata/cover?${new URLSearchParams({ url: coverUrl })}`
    : coverUrl;
}

export function isAllowedCoverUrl(catalogues: Catalogues, url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  const { openLibrary, openLibraryCovers, googleBooks, dnb, dnbCovers } =
    catalogues;
  const sourceHosts = [
    openLibrary,
    openLibraryCovers,
    googleBooks,
    dnb,
    dnbCovers,
  ].flatMap((base) => (base ? [new URL(base).host] : []));
  return (
    sourceHosts.includes(url.host) ||
    imageHosts.some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
    )
  );
}

/**
 * Downloads a cover image found by a lookup. Only fetches from the sources and
 * their image hosts, also across redirects, so a stored URL cannot be used to
 * reach other hosts.
 */
export async function downloadCover(
  catalogues: Catalogues,
  coverUrl: string,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  let url = new URL(coverUrl);
  for (let redirects = 0; ; redirects++) {
    if (!isAllowedCoverUrl(catalogues, url)) {
      throw new Error(`Covers are not downloaded from ${url.host}`);
    }
    const res = await fetch(url, {
      headers: { "user-agent": userAgent },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      if (redirects >= maxRedirects) throw new Error("Too many redirects");
      url = new URL(location, url);
      continue;
    }
    if (!res.ok || !res.body) {
      throw new Error(`Cover download answered ${res.status}`);
    }
    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim();
    if (!contentType || !coverTypes.includes(contentType)) {
      throw new Error(`Cover is not an image: ${contentType}`);
    }
    if (Number(res.headers.get("content-length")) > maxCoverBytes) {
      throw new Error("Cover is too large");
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > maxCoverBytes) throw new Error("Cover is too large");
      chunks.push(chunk);
    }
    return { bytes: Buffer.concat(chunks), contentType };
  }
}
