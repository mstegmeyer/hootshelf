import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { IsbnAnswer } from "../open-library.ts";
import type { SourceName } from "../source.ts";

const read = (name: string) => {
  const file = join(import.meta.dirname, name);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
};

type ReadApiRecording =
  | {
      records?: Record<
        string,
        {
          data?: IsbnAnswer["book"];
          details?: { details?: IsbnAnswer["edition"] };
        }
      >;
    }
  | [];

/**
 * Open Library's answers about an ISBN, from a recording of its Read API,
 * which holds the Books API's `data` and the edition record together.
 */
export function answerOf(recording: ReadApiRecording): IsbnAnswer {
  const record = Array.isArray(recording)
    ? undefined
    : Object.values(recording.records ?? {})[0];
  return { book: record?.data, edition: record?.details?.details ?? {} };
}

/** The ISBNs the DNB cover service had an image for when recorded. */
export const dnbCoverIsbns = [
  "9783257229530",
  "9783257073690",
  "9783963232176",
  "9783442492114",
];

/** Open Library lists a work's editions only when the work's key is asked for. */
function withoutEditions(search: string) {
  const { docs, ...rest } = JSON.parse(search);
  const works = docs.map((work: object) => ({
    ...work,
    editions: { numFound: 0, docs: [] },
  }));
  return JSON.stringify({ ...rest, docs: works });
}

/**
 * The recorded answer to a request to one of the sources, chosen by path and
 * query. Unknown ISBNs get the service's empty answer. Shared by the unit tests
 * and the end-to-end stub server. A DNB cover is answered without its image.
 */
export function recordedResponse(url: URL) {
  const params = url.searchParams;
  if (url.pathname.endsWith("/opac/mvb/cover")) {
    const found = dnbCoverIsbns.includes(params.get("isbn") ?? "");
    return {
      source: "dnb" as SourceName,
      status: found ? 200 : 404,
      body: "",
      contentType: found ? "image/jpeg" : "text/html",
    };
  }
  // Only digits reach the file name.
  const isbn = (value: string | undefined) =>
    value && /^\d{13}$/.test(value) ? value : "unknown";
  if (url.pathname.endsWith("/api/SRU")) {
    const asked = /^bib\.isbn any "(\d{13})/.exec(params.get("query") ?? "");
    return {
      source: "bnf" as SourceName,
      status: 200,
      body:
        read(`bnf-isbn-${isbn(asked?.[1])}.xml`) ?? read("bnf-empty.xml") ?? "",
      contentType: "text/xml",
    };
  }
  if (url.pathname.endsWith("/view/sru/34BNE_INST")) {
    const asked = params.get("query")?.replace("alma.isbn=", "");
    return {
      source: "bne" as SourceName,
      status: 200,
      body: read(`bne-isbn-${isbn(asked)}.xml`) ?? read("bne-empty.xml") ?? "",
      contentType: "text/xml",
    };
  }
  // Open Library's Books API and edition records, from the Read API's recording.
  const bibkey = params.get("bibkeys");
  const editionIsbn = /\/isbn\/([^/]+)\.json$/.exec(url.pathname)?.[1];
  if (url.pathname.endsWith("/api/books") || editionIsbn) {
    const recording = read(
      `openlibrary-isbn-${isbn(editionIsbn ?? bibkey?.replace(/^ISBN:/, ""))}.json`,
    );
    const { book, edition } = answerOf(recording ? JSON.parse(recording) : []);
    const found = editionIsbn ? book !== undefined : true;
    return {
      source: "openlibrary" as SourceName,
      status: found ? 200 : 404,
      body: JSON.stringify(
        editionIsbn ? edition : book && bibkey ? { [bibkey]: book } : {},
      ),
      contentType: "application/json",
    };
  }
  const [source, file, fallback, contentType]: [
    SourceName,
    string,
    string,
    string,
  ] = url.pathname.endsWith("/sru/dnb")
    ? [
        "dnb",
        params.get("query")?.startsWith("isbn=")
          ? `dnb-isbn-${isbn(params.get("query")?.slice(5))}.xml`
          : "dnb-search.xml",
        "dnb-empty.xml",
        "application/xml",
      ]
    : url.pathname.endsWith("/books/v1/volumes")
      ? [
          "googlebooks",
          params.get("q")?.startsWith("isbn:")
            ? `googlebooks-isbn-${isbn(params.get("q")?.slice(5))}.json`
            : "googlebooks-search.json",
          "googlebooks-empty.json",
          "application/json",
        ]
      : [
          "openlibrary",
          url.pathname.endsWith("/editions.json")
            ? `openlibrary-editions-${/OL\d+W/.exec(url.pathname)?.[0]}.json`
            : params.get("q")?.startsWith("isbn:")
              ? `openlibrary-work-${isbn(params.get("q")?.slice(5))}.json`
              : "openlibrary-search.json",
          "openlibrary-empty.json",
          "application/json",
        ];
  const body = read(file) ?? read(fallback) ?? "";
  const hidesEditions =
    file === "openlibrary-search.json" &&
    !params.get("fields")?.split(",").includes("key");
  return {
    source,
    status: 200,
    body: hidesEditions ? withoutEditions(body) : body,
    contentType,
  };
}
