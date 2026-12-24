import { isbn10Of } from "@hootshelf/core";
import type { Element } from "@xmldom/xmldom";
import {
  allValues,
  bookWithIsbn,
  clean,
  datafields,
  first,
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

const unimarcNamespace = "info:lc/xmlns/marcxchange-v2";

const nameIn = (field: Element) =>
  [values(field, "b")[0], values(field, "a")[0]].filter(Boolean).join(" ");

// Records from 2026 on give the role in words or not at all, and may list the
// author among the contributors (702).
function authorsOf(record: Element) {
  const people = ["700", "701", "702"].flatMap((tag) =>
    datafields(record, tag),
  );
  const authors = people.filter(
    (field) =>
      values(field, "4").includes("070") ||
      values(field, "c").includes("Auteur du texte"),
  );
  const withoutRole = people.filter(
    (field) => !values(field, "4").length && !values(field, "c").length,
  );
  return (authors.length ? authors : withoutRole).map(nameIn);
}

const numberIn = (text: string | undefined) => {
  const number = /\d+/.exec(text ?? "");
  return number ? Number(number[0]) : null;
};

// A set without a volume number is the publisher's series, not the story's.
function seriesOf(record: Element, title: string, volume: string | undefined) {
  for (const set of datafields(record, "461")) {
    const name = clean(values(set, "t")[0])?.replace(/\.$/, "");
    const position = numberIn(values(set, "v")[0]);
    if (name && position !== null) return { name, position };
  }
  const position = numberIn(volume);
  return position === null ? null : { name: title, position };
}

function parseRecord(record: Element, isbnFields: Element[]): Candidate | null {
  const title = clean(first(record, "200", "a"));
  if (!title) return null;
  const volume = first(record, "200", "h");
  const part = clean(first(record, "200", "i"));
  const numbered = volume ? `${title} ${volume}` : title;
  return candidate("bnf", part ? `${numbered}: ${part}` : numbered, {
    subtitle: clean(first(record, "200", "e")),
    authors: authorsOf(record),
    description: first(record, "330", "a"),
    pageCount: pagesIn(first(record, "215", "a")),
    publishedYear: yearOf(
      first(record, "214", "d") ?? first(record, "210", "d"),
    ),
    publisher: clean(first(record, "214", "c") ?? first(record, "210", "c")),
    language: languageOf(first(record, "101", "a")),
    categories: ["606", "608"].flatMap((tag) => allValues(record, tag, "a")),
    bindings: isbnFields.flatMap((field) => values(field, "b")),
    series: seriesOf(record, title, volume),
  });
}

/** SRU searchRetrieve response with UNIMARC records. */
export const parseBnfBook = (xml: string, isbn13: string) =>
  bookWithIsbn(marcRecords(xml, unimarcNamespace), "010", isbn13, parseRecord);

/** The catalogue of the Bibliothèque nationale de France, asked by ISBN only. */
export function bnf(baseUrl: string): Source {
  return {
    name: "bnf",
    async byIsbn(isbn13) {
      // Older books are only found under the ISBN-10 printed in them.
      const isbns = [isbn13, isbn10Of(isbn13)].filter(Boolean).join(" ");
      const xml = await searchRetrieve(baseUrl, {
        version: "1.2",
        query: `bib.isbn any "${isbns}"`,
        recordSchema: "unimarcXchange",
        maximumRecords: 10,
      });
      return parseBnfBook(xml, isbn13);
    },
  };
}
