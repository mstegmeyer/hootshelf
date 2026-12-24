import { normalizeIsbn } from "@hootshelf/core";
import { DOMParser, type Element } from "@xmldom/xmldom";
import { type Candidate, get } from "./source.ts";

export const marc21Namespace = "http://www.loc.gov/MARC21/slim";

/** The answer of an SRU server, the search interface of library catalogues. */
export async function searchRetrieve(
  baseUrl: string,
  params: {
    version: string;
    query: string;
    recordSchema: string;
    maximumRecords: number;
  },
) {
  const url = new URL(baseUrl);
  url.search = new URLSearchParams({
    ...params,
    operation: "searchRetrieve",
    maximumRecords: String(params.maximumRecords),
  }).toString();
  return (await get(url)).text();
}

/** The records of an SRU answer; its own envelopes are called "record" too. */
export function marcRecords(xml: string, namespace: string): Element[] {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  return [...doc.getElementsByTagNameNS(namespace, "record")];
}

export const datafields = (record: Element, tag: string) =>
  [...record.getElementsByTagNameNS("*", "datafield")].filter(
    (field) => field.getAttribute("tag") === tag,
  );

export const values = (field: Element, code: string) =>
  [...field.getElementsByTagNameNS("*", "subfield")]
    .filter((sub) => sub.getAttribute("code") === code)
    // The DNB sends decomposed characters ("u" followed by a combining diaeresis).
    .map((sub) => (sub.textContent ?? "").normalize("NFC"));

export const allValues = (record: Element, tag: string, code: string) =>
  datafields(record, tag).flatMap((field) => values(field, code));

export const first = (record: Element, tag: string, code: string) =>
  allValues(record, tag, code)[0];

// MARC and UNIMARC wrap leading articles ignored for sorting in these control
// characters.
export const clean = (text: string | undefined) =>
  text?.replace(/[\u0088\u0089\u0098\u009c]/g, "").trim();

/** "Schlink, Bernhard" becomes "Bernhard Schlink". */
export const displayName = (name: string) =>
  name.replace(/^([^,]+), ([^,]+)$/, "$2 $1");

/** The pages in "1 vol. (332 p.)", "1 volume/191 pages" or "445 páginas". */
export function pagesIn(extent: string | undefined) {
  const pages = /(\d+) (?:p\b|pages|pág)/.exec(extent ?? "");
  return pages ? Number(pages[1]) : null;
}

/**
 * The book with the ISBN. A catalogue also answers with records that only
 * mention it, such as the e-book's, so one whose own ISBN it is goes first, and
 * of those one with a page count. `parse` gets the ISBN's own fields.
 */
export function bookWithIsbn(
  records: Element[],
  isbnTag: string,
  isbn13: string,
  parse: (record: Element, ownFields: Element[]) => Candidate | null,
): Candidate | null {
  const found = records.flatMap((record) => {
    const ownFields = datafields(record, isbnTag).filter((field) =>
      values(field, "a").some((isbn) => normalizeIsbn(isbn) === isbn13),
    );
    const book = parse(record, ownFields);
    return book ? [{ book, isOwn: ownFields.length > 0 }] : [];
  });
  const own = found.filter(({ isOwn }) => isOwn);
  const best = own.find(({ book }) => book.pageCount) ?? own[0] ?? found[0];
  return best ? { ...best.book, isbn13 } : null;
}
