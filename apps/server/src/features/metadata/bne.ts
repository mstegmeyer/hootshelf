import type { Element } from "@xmldom/xmldom";
import {
  allValues,
  bookWithIsbn,
  clean,
  datafields,
  displayName,
  first,
  marc21Namespace,
  marcRecords,
  pagesIn,
  searchRetrieve,
  values,
} from "./marc.ts";
import {
  type Candidate,
  candidate,
  languageOf,
  type Source,
  yearOf,
} from "./source.ts";

// Cataloguing rules end a field with the punctuation that precedes the next.
const withoutPunctuation = (text: string | undefined) =>
  clean(text)?.replace(/[\s:;,/=]+$/, "");

const isAuthor = (field: Element) =>
  values(field, "4").includes("aut") || values(field, "e").includes("autor");

function authorsOf(record: Element) {
  const names = [
    ...datafields(record, "100"),
    ...datafields(record, "700").filter(isAuthor),
  ].flatMap((field) => withoutPunctuation(values(field, "a")[0]) ?? []);
  return [...new Set(names)].map(displayName);
}

/** The language in the fixed positions of field 008, which every record has. */
function codedLanguage(record: Element) {
  const coded = [
    ...record.getElementsByTagNameNS(marc21Namespace, "controlfield"),
  ].find((field) => field.getAttribute("tag") === "008");
  return coded?.textContent?.slice(35, 38).trim();
}

function parseRecord(record: Element, isbnFields: Element[]): Candidate | null {
  const title = withoutPunctuation(first(record, "245", "a"));
  if (!title) return null;
  return candidate("bne", title, {
    subtitle: withoutPunctuation(first(record, "245", "b")),
    authors: authorsOf(record),
    pageCount: pagesIn(first(record, "300", "a")),
    publishedYear: yearOf(
      first(record, "264", "c") ?? first(record, "260", "c"),
    ),
    publisher: withoutPunctuation(
      first(record, "264", "b") ?? first(record, "260", "b"),
    ),
    language: languageOf(first(record, "041", "a") ?? codedLanguage(record)),
    categories: ["650", "653", "655"].flatMap((tag) =>
      allValues(record, tag, "a"),
    ),
    bindings: isbnFields.flatMap((field) => values(field, "q")),
  });
}

/** SRU searchRetrieve response with MARC21-xml records. */
export const parseBneBook = (xml: string, isbn13: string) =>
  bookWithIsbn(marcRecords(xml, marc21Namespace), "020", isbn13, parseRecord);

/** The catalogue of the Biblioteca Nacional de España, asked by ISBN only. */
export function bne(baseUrl: string): Source {
  return {
    name: "bne",
    async byIsbn(isbn13) {
      const xml = await searchRetrieve(baseUrl, {
        version: "1.2",
        query: `alma.isbn=${isbn13}`,
        recordSchema: "marcxml",
        maximumRecords: 10,
      });
      return parseBneBook(xml, isbn13);
    },
  };
}
