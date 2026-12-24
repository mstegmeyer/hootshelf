import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseBneBook } from "./bne.ts";
import { parseBnfBook } from "./bnf.ts";
import { parseRecords } from "./dnb.ts";
import { parseVolumes } from "./google-books.ts";
import { parseBook, parseSearch, parseSeries } from "./open-library.ts";

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");
const json = (name: string) => JSON.parse(fixture(name));

describe("Open Library", () => {
  it("parses a Books API record", () => {
    expect(
      parseBook(json("openlibrary-isbn-9780140328721.json"), "9780140328721"),
    ).toEqual({
      isbn13: "9780140328721",
      title: "Fantastic Mr. Fox",
      subtitle: null,
      authors: ["Roald Dahl"],
      description: null,
      pageCount: 96,
      publishedYear: 1988,
      publisher: null,
      language: null,
      coverUrl: "https://covers.openlibrary.org/b/id/15152634-L.jpg",
      sources: ["openlibrary"],
      categories: [],
      bindings: [],
      series: null,
    });
  });

  it("takes the publisher from a record and from a search result's edition", () => {
    const record = {
      data: { title: "Momo", publishers: [{ name: "Thienemann" }] },
    };
    expect(
      parseBook({ records: { "/books/OL1M": record } }, "9783522177503")
        ?.publisher,
    ).toBe("Thienemann");
    const [result] = parseSearch({
      docs: [{ editions: { docs: [{ title: "Momo", publisher: ["Piper"] }] } }],
    });
    expect(result?.publisher).toBe("Piper");
  });

  it("takes the cover id -1 as no cover", () => {
    const record = {
      data: {
        title: "One Hundred Years of Solitude",
        cover: { large: "https://covers.openlibrary.org/b/id/-1-L.jpg" },
      },
    };
    expect(
      parseBook({ records: { "/books/OL1M": record } }, "9780060883287")
        ?.coverUrl,
    ).toBeNull();
    expect(
      parseSearch({ docs: [{ title: "One Hundred Years", cover_i: -1 }] })[0]
        ?.coverUrl,
    ).toBeNull();
  });

  it("takes the subjects as categories", () => {
    const book = parseBook(
      json("openlibrary-isbn-9781640973985.json"),
      "9781640973985",
    );
    expect(book?.categories).toEqual(["Travel"]);
  });

  it("takes the edition's physical format as a binding statement", () => {
    const book = parseBook(
      json("openlibrary-isbn-9783442774241.json"),
      "9783442774241",
    );
    expect(book?.bindings).toEqual(["Taschenbuch"]);
  });

  it("extracts series name and optional position from the edition", () => {
    const withSeries = (series: string[]) =>
      parseBook(
        {
          records: {
            "/books/OL1M": {
              data: { title: "Chamber of Secrets" },
              details: { details: { series } },
            },
          },
        },
        "9780747538493",
      )?.series;

    expect(withSeries(["Harry Potter #2"])).toEqual({
      name: "Harry Potter",
      position: 2,
    });
    expect(withSeries(["The Witcher, Book 1.5"])).toEqual({
      name: "The Witcher",
      position: 1.5,
    });
    expect(withSeries(["Discworld ; 4"])).toEqual({
      name: "Discworld",
      position: 4,
    });
    expect(withSeries(["Dune Chronicles"])).toEqual({
      name: "Dune Chronicles",
      position: null,
    });
    expect(withSeries(["Reclams  Universal Bibliothek  1"])).toEqual({
      name: "Reclams Universal Bibliothek",
      position: 1,
    });
    expect(withSeries(["Discworld 4.5"])).toEqual({
      name: "Discworld",
      position: 4.5,
    });
    expect(withSeries(["  Dune \t Chronicles "])).toEqual({
      name: "Dune Chronicles",
      position: null,
    });
    expect(parseSeries([])).toBeNull();
  });

  it("returns null for an unknown ISBN", () => {
    expect(parseBook([], "9780000000002")).toBeNull();
  });

  it("parses search results from their best-matching edition", () => {
    const results = parseSearch(json("openlibrary-search.json"));
    expect(results).toHaveLength(3);
    expect(results[0]).toEqual({
      isbn13: "9783257229530",
      title: "Der Vorleser",
      subtitle: null,
      authors: ["Bernhard Schlink"],
      description: null,
      pageCount: null,
      publishedYear: 1997,
      publisher: null,
      language: "de",
      coverUrl: "https://covers.openlibrary.org/b/id/8782586-L.jpg",
      sources: ["openlibrary"],
      categories: [],
      bindings: [],
      series: null,
    });
  });
});

describe("Google Books", () => {
  it("parses volumes", () => {
    expect(parseVolumes(json("googlebooks-isbn-9780140328721.json"))).toEqual([
      {
        isbn13: "9780140328721",
        title: "Fantastic Mr Fox",
        subtitle: null,
        authors: ["Roald Dahl"],
        description: "Three farmers set out to catch a clever fox.",
        pageCount: 112,
        publishedYear: 2007,
        publisher: "Puffin",
        language: "en",
        coverUrl:
          "https://books.google.com/books/content?id=fixture-mr-fox&printsec=frontcover&img=1&zoom=1&source=gbs_api",
        sources: ["googlebooks"],
        categories: [],
        bindings: [],
        series: null,
      },
    ]);
  });

  it("parses an empty result", () => {
    expect(parseVolumes(json("googlebooks-empty.json"))).toEqual([]);
  });

  it("takes the categories", () => {
    const [volume] = parseVolumes({
      items: [
        { volumeInfo: { title: "Born a Crime", categories: ["Biography"] } },
      ],
    });
    expect(volume?.categories).toEqual(["Biography"]);
  });
});

describe("DNB", () => {
  it("parses a MARC21 record", () => {
    expect(parseRecords(fixture("dnb-isbn-9783257229530.xml"))).toEqual([
      {
        isbn13: "9783257229530",
        title: "Der Vorleser",
        subtitle: "Roman",
        authors: ["Bernhard Schlink"],
        description: null,
        pageCount: 206,
        publishedYear: 1997,
        publisher: "Diogenes",
        language: "de",
        coverUrl: null,
        sources: ["dnb"],
        categories: [],
        bindings: ["kart.", "kart."],
        series: null,
      },
    ]);
  });

  it("parses search results and skips translators", () => {
    const results = parseRecords(fixture("dnb-search.xml"));
    expect(results.map((r) => [r.isbn13, r.title, r.authors])).toEqual([
      ["9783257073690", "Der Vorleser", ["Bernhard Schlink"]],
      [
        "9783963232176",
        "Der Vorleser – Bernhard Schlink – Lehrerheft",
        ["Dr. Gesine Heddrich"],
      ],
      ["9786192650483", "Četecăt", ["Bernhard Schlink"]],
    ]);
    expect(results[0]?.publishedYear).toBe(2025);
    expect(results[2]?.language).toBe("bg");
  });

  it("drops a search hit that has the word only as a French elision", () => {
    const titles = parseRecords(fixture("dnb-search-dune.xml"), "dune").map(
      (r) => r.title,
    );
    expect(titles).toEqual([
      "Dune – Der Herr des Wüstenplaneten",
      "Dune Messiah – Die Graphic Novel. Band 01",
      "Les Soeurs de la Dune",
    ]);
  });

  it("keeps a name with a capital after the apostrophe", () => {
    const found = (name: string, query: string) =>
      parseRecords(fixture(name), query).map((r) => r.authors[0]);
    // Each second record names Marlon Lamour or Katia D'Angelo further down.
    expect(found("dnb-search-lamour.xml", "Lamour")).toEqual([
      "Sandrine Lamour",
      "Christoph Becker",
    ]);
    expect(found("dnb-search-dangelo.xml", "Dangelo")).toEqual([
      "Vivi D'Angelo",
      "Filomena Anzivino",
    ]);
  });

  it("keeps a hit found under a name the record does not carry", () => {
    expect(
      parseRecords(fixture("dnb-search-dostojewski.xml"), "Dostojewski"),
    ).toHaveLength(2);
  });

  it("parses an empty result", () => {
    expect(parseRecords(fixture("dnb-empty.xml"))).toEqual([]);
  });

  it("collects subject headings, genre terms and keywords as categories", () => {
    const [record] = parseRecords(fixture("dnb-isbn-9783442492114.xml"));
    expect(record?.categories).toEqual(
      expect.arrayContaining([
        "Historische Romane und Erzählungen",
        "Krimis, Thriller, Spionage",
        "Historischer Roman",
        "(VLB-WN)2121: Taschenbuch / Belletristik/Krimis, Thriller, Spionage",
        "(BISAC Subject Heading)FIC014000",
      ]),
    );
    const [cookbook] = parseRecords(fixture("dnb-isbn-9783897484832.xml"));
    expect(cookbook?.categories).toEqual(
      expect.arrayContaining(["Kochbuch", "Kindersachbuch"]),
    );
  });
});

describe("BnF", () => {
  const book = (isbn13: string) =>
    parseBnfBook(fixture(`bnf-isbn-${isbn13}.xml`), isbn13);

  it("parses a UNIMARC record", () => {
    expect(book("9782072895098")).toEqual({
      isbn13: "9782072895098",
      title: "L'anomalie",
      subtitle: "roman",
      authors: ["Hervé Le Tellier"],
      description: expect.stringMatching(/^« Il est une chose admirable/),
      pageCount: 332,
      publishedYear: 2020,
      publisher: "Gallimard",
      language: "fr",
      coverUrl: null,
      sources: ["bnf"],
      categories: [],
      bindings: ["br."],
      series: null,
    });
  });

  it("parses a book listed under its ISBN-10 and its publisher's series as none", () => {
    expect(book("9782070360024")).toMatchObject({
      isbn13: "9782070360024",
      title: "L'Étranger",
      authors: ["Albert Camus"],
      pageCount: 191,
      publishedYear: 1971,
      series: null,
    });
    expect(book("9791095373384")).toMatchObject({
      title: "Sambala",
      series: null,
    });
  });

  it("puts the volume in the title and takes the series with it", () => {
    expect(book("9782723478991")).toMatchObject({
      title: "One Piece 56",
      authors: ["Eiichirō Oda"],
      pageCount: 208,
      series: { name: "One piece", position: 56 },
    });
  });

  it("reads this year's records, which name no code for the author", () => {
    expect(book("9782344068922")).toMatchObject({
      title: "One Piece 112",
      authors: ["Eiichirō Oda"],
      pageCount: 208,
      series: { name: "One Piece", position: 112 },
    });
  });

  it("takes every author and the binding", () => {
    expect(book("9782012101753")).toMatchObject({
      authors: ["René Goscinny", "Albert Uderzo"],
      bindings: ["rel."],
    });
  });

  it("returns null for an unknown ISBN", () => {
    expect(parseBnfBook(fixture("bnf-empty.xml"), "9782000000006")).toBeNull();
  });
});

describe("BNE", () => {
  const book = (isbn13: string) =>
    parseBneBook(fixture(`bne-isbn-${isbn13}.xml`), isbn13);

  it("parses a MARC21 record without its trailing punctuation", () => {
    expect(book("9788411192477")).toEqual({
      isbn13: "9788411192477",
      title: "Hábitos atómicos",
      subtitle: "cambios pequeños, resultados extraordinarios",
      authors: ["James Clear"],
      description: null,
      pageCount: 445,
      publishedYear: 2025,
      publisher: "Diana",
      language: "es",
      coverUrl: null,
      sources: ["bne"],
      categories: ["Hábitos (Psicología)", "Publicaciones de autoayuda"],
      bindings: [],
      series: null,
    });
  });

  it("takes the printed book, not the e-book that also names its ISBN", () => {
    expect(book("9788408258360")).toMatchObject({
      title: "Romper el círculo",
      authors: ["Colleen Hoover"],
      pageCount: 399,
      publishedYear: 2022,
    });
  });

  it("prefers the record with a page count when two are about the ISBN", () => {
    expect(book("9788466373005")).toMatchObject({
      authors: ["Robert T. Kiyosaki"],
      pageCount: 377,
    });
  });

  it("parses a book listed under its ISBN-10", () => {
    expect(book("9788478888610")).toMatchObject({
      isbn13: "9788478888610",
      title: "Harry Potter y la piedra filosofal",
      authors: ["J. K. Rowling"],
      pageCount: 255,
      publishedYear: 2004,
    });
  });

  it("takes the binding of the ISBN asked for and names an author once", () => {
    expect(book("9791387729202")).toMatchObject({
      authors: [
        "Salvador Dalí",
        "Dawn Ades",
        "Jaime Brihuega",
        "Ignacio Gómez de Liaño",
        "William Jeffet",
      ],
      bindings: ["tapa dura"],
    });
    const xml = fixture("bne-isbn-9791387729202.xml");
    expect(parseBneBook(xml, "9791387729219")?.bindings).toEqual([
      "tapa blanda",
    ]);
  });

  it("returns null for an unknown ISBN", () => {
    expect(parseBneBook(fixture("bne-empty.xml"), "9788408999997")).toBeNull();
  });
});
