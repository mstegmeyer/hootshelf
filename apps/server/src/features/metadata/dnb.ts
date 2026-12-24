import { normalizeIsbn } from "@hootshelf/core";
import type { Element } from "@xmldom/xmldom";
import {
  allValues,
  clean,
  datafields,
  displayName,
  first,
  marc21Namespace,
  marcRecords,
  searchRetrieve,
  values,
} from "./marc.ts";
import {
  type Candidate,
  candidate,
  languageOf,
  type Source,
  timeoutMs,
  userAgent,
  yearOf,
} from "./source.ts";

// Shorter than a lookup's, so that a slow cover service cannot stall a search.
const searchCoverTimeoutMs = 2000;

// Main author plus added entries with the relator code "aut", skipping
// translators, editors and illustrators.
const authorsOf = (record: Element) =>
  [
    ...datafields(record, "100"),
    ...datafields(record, "700").filter((field) =>
      values(field, "4").includes("aut"),
    ),
  ]
    .flatMap((field) => values(field, "a"))
    .map(displayName);

function parseRecord(record: Element): Candidate | null {
  const title = clean(first(record, "245", "a"));
  if (!title) return null;
  const isbns = allValues(record, "020", "a").map(normalizeIsbn);
  const pages = /(\d+) (S\.|Seiten)/.exec(first(record, "300", "a") ?? "");
  return candidate("dnb", title, {
    isbn13: isbns.find((isbn) => isbn !== null),
    subtitle: clean(first(record, "245", "b")),
    authors: authorsOf(record),
    pageCount: pages ? Number(pages[1]) : null,
    publishedYear: yearOf(
      first(record, "264", "c") ?? first(record, "260", "c"),
    ),
    language: languageOf(first(record, "041", "a")),
    // Subject headings, genre terms and the publisher's keywords, among them
    // the product group as "(VLB-WN)…" and BISAC codes.
    categories: ["650", "655", "689", "653"].flatMap((tag) =>
      allValues(record, tag, "a"),
    ),
    // "Broschur : EUR 16.00 (DE)": the binding precedes the price.
    bindings: [
      ...allValues(record, "020", "c").map(
        (terms) => terms.split(" : ")[0] ?? "",
      ),
      ...allValues(record, "653", "a").filter((keyword) =>
        /^\((Produktform|VLB-PF|VLB-WN)\)/.test(keyword),
      ),
    ],
  });
}

/** SRU searchRetrieve response with MARC21-xml records. */
export function parseRecords(xml: string): Candidate[] {
  return marcRecords(xml, marc21Namespace).flatMap(
    (record) => parseRecord(record) ?? [],
  );
}

/**
 * The DNB cover service's URL for the ISBN when it has an image for it. SRU
 * records carry no cover, and the service is only worth linking once it is
 * known to answer with an image. Any failure means no cover.
 */
async function checkedCover(
  coversUrl: string | null,
  isbn13: string,
  timeout: number,
) {
  if (!coversUrl) return null;
  const url = new URL(coversUrl);
  url.searchParams.set("isbn", isbn13);
  try {
    const res = await fetch(url, {
      method: "HEAD",
      headers: { "user-agent": userAgent },
      signal: AbortSignal.timeout(timeout),
    });
    const isImage = res.headers.get("content-type")?.startsWith("image/");
    return res.status === 200 && isImage ? url.toString() : null;
  } catch {
    return null;
  }
}

export function dnb(baseUrl: string, coversUrl: string | null): Source {
  const search = async (query: string, maximumRecords: number) =>
    parseRecords(
      await searchRetrieve(baseUrl, {
        version: "1.1",
        query,
        recordSchema: "MARC21-xml",
        maximumRecords,
      }),
    );
  return {
    name: "dnb",
    async byIsbn(isbn13) {
      const cover = checkedCover(coversUrl, isbn13, timeoutMs);
      const [found] = await search(`isbn=${isbn13}`, 1);
      return found ? { ...found, isbn13, coverUrl: await cover } : null;
    },
    async search(query) {
      const found = await search(
        `WOE all "${query.replace(/["\\]/g, " ")}" and mat=books`,
        10,
      );
      return Promise.all(
        found.map(async (result) =>
          result.isbn13
            ? {
                ...result,
                coverUrl: await checkedCover(
                  coversUrl,
                  result.isbn13,
                  searchCoverTimeoutMs,
                ),
              }
            : result,
        ),
      );
    },
  };
}
