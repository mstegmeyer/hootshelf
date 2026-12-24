import { fold, normalizeIsbn } from "@hootshelf/core";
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
    publisher: clean(first(record, "264", "b") ?? first(record, "260", "b")),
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

// A French elision, as in "d'une". A capital after the apostrophe makes it a
// name, as in "D'Angelo".
const elision = /(?<![\p{L}\p{N}])([cdjlmnstCDJLMNST]|[Qq]u)['’](?=\p{Ll})/gu;

const wordsIn = (text: string) => fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Whether the record answers a query word only because the DNB's index drops
 * apostrophes: "d'une" for "Dune". A word the record shows nowhere is no such
 * case; the DNB also knows names by forms that the record does not carry.
 */
function matchesByElision(record: Element, query: string) {
  const text = [...record.getElementsByTagNameNS("*", "subfield")]
    .map((subfield) => subfield.textContent)
    .join(" ")
    .normalize("NFC");
  const runTogether = new Set(wordsIn(text.replace(elision, "$1")));
  const apart = new Set(wordsIn(text.replace(elision, "$1 ")));
  return wordsIn(query).some(
    (word) => runTogether.has(word) && !apart.has(word),
  );
}

/**
 * SRU searchRetrieve response with MARC21-xml records, without those that
 * match the query of a search by an elision only.
 */
export function parseRecords(xml: string, query = ""): Candidate[] {
  return marcRecords(xml, marc21Namespace).flatMap((record) =>
    matchesByElision(record, query) ? [] : (parseRecord(record) ?? []),
  );
}

/**
 * The CQL of a search by title or author, or null when the query has no word.
 * The index of all terms would also match summaries and the descriptions of
 * pages. An ISBN typed into the search is in neither of the two indexes.
 */
function searchCql(query: string) {
  const isbn13 = normalizeIsbn(query);
  const clauses = isbn13
    ? [`isbn=${isbn13}`]
    : query
        .replace(/["\\]/g, " ")
        .split(/\s+/)
        .filter((word) => /[\p{L}\p{N}]/u.test(word))
        .map((word) => `(tit all "${word}" or per all "${word}")`);
  return clauses.length ? [...clauses, "mat=books"].join(" and ") : null;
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
  const retrieve = (query: string, maximumRecords: number) =>
    searchRetrieve(baseUrl, {
      version: "1.1",
      query,
      recordSchema: "MARC21-xml",
      maximumRecords,
    });
  return {
    name: "dnb",
    async byIsbn(isbn13) {
      const cover = checkedCover(coversUrl, isbn13, timeoutMs);
      const [found] = parseRecords(await retrieve(`isbn=${isbn13}`, 1));
      return found ? { ...found, isbn13, coverUrl: await cover } : null;
    },
    async search(query) {
      const cql = searchCql(query);
      if (!cql) return [];
      const found = parseRecords(await retrieve(cql, 10), query);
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
