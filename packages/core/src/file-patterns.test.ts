import { describe, expect, it } from "vitest";
import {
  type BookNames,
  checkPattern,
  defaultPatterns,
  fileParts,
  knownWords,
  layoutOfPatterns,
  patternKinds,
  patternLayouts,
  trackParts,
  usesSeries,
  wordsOf,
} from "./file-patterns.ts";

const dune: BookNames = {
  author: "Frank Herbert",
  authorSort: "Herbert, Frank",
  title: "Dune Messiah",
  series: "Dune",
  number: 2,
  year: 1969,
  language: "en",
};
const plague: BookNames = {
  ...dune,
  title: "The White Plague",
  series: null,
  number: null,
  year: 1982,
};
const series = "{author_sort}/{series}/{number - }{title}";

describe("filling a pattern", () => {
  it.each([
    [series, dune, ["Herbert, Frank", "Dune", "02 - Dune Messiah"]],
    [series, plague, ["Herbert, Frank", "The White Plague"]],
    [
      series,
      { ...dune, number: 1.5 },
      ["Herbert, Frank", "Dune", "01.5 - Dune Messiah"],
    ],
    [
      series,
      { ...dune, number: null },
      ["Herbert, Frank", "Dune", "Dune Messiah"],
    ],
    [series, { ...dune, series: null }, ["Herbert, Frank", "Dune Messiah"]],
    ["{title}{ (year)}", { ...dune, year: null }, ["Dune Messiah"]],
    ["{title}{ (year)}", dune, ["Dune Messiah (1969)"]],
    ["{language}/{title}", dune, ["en", "Dune Messiah"]],
    [
      "{author}/{title}",
      { ...dune, author: "" },
      ["Unknown author", "Dune Messiah"],
    ],
    [
      "{author_sort}/{title}",
      { ...dune, authorSort: "" },
      ["Unknown author", "Dune Messiah"],
    ],
    [
      "{author}/{title}/{series}",
      plague,
      ["Frank Herbert", "The White Plague"],
    ],
    ["/{title}//", dune, ["Dune Messiah"]],
    ["{title}", { ...dune, title: "Either/Or" }, ["Either_Or"]],
    ["{title}", { ...dune, title: "{series}" }, ["{series}"]],
    ["{title}", { ...dune, title: "..." }, ["_"]],
    ["{Vol. number - }{title}", dune, ["Vol. 02 - Dune Messiah"]],
    ["{Band number - }{title}", plague, ["The White Plague"]],
    ["{numbers: number} {title}", dune, ["numbers_ 02 Dune Messiah"]],
    ["{track - title}", dune, ["track - Dune Messiah"]],
    ["{title} {", dune, ["Dune Messiah {"]],
    ["}{year}/{title}", dune, ["}1969", "Dune Messiah"]],
  ])("fills %s", (pattern, book, parts) =>
    expect(fileParts(pattern, book)).toEqual(parts),
  );
});

describe("checking a pattern", () => {
  it.each([
    ["ebook", " ", { code: "empty" }],
    ["ebook", `{title}${"x".repeat(200)}`, { code: "tooLong" }],
    ["ebook", `{title}${"x".repeat(193)}`, null],
    ["ebook", "{title", { code: "brace" }],
    ["ebook", "title}{title}", { code: "brace" }],
    ["ebook", "{{title}}", { code: "brace" }],
    [
      "ebook",
      "{autor}/{title}",
      {
        code: "unknownWord",
        part: "{autor}",
        typed: "autor",
        typedAt: 1,
        suggestion: "{author}",
      },
    ],
    [
      "ebook",
      "{Title}",
      {
        code: "unknownWord",
        part: "{Title}",
        typed: "Title",
        typedAt: 1,
        suggestion: "{title}",
      },
    ],
    [
      "ebook",
      "{title}/{track}",
      {
        code: "unknownWord",
        part: "{track}",
        typed: null,
        typedAt: null,
        suggestion: null,
      },
    ],
    [
      "audiobook",
      "{title}{ - track_title}",
      {
        code: "unknownWord",
        part: "{ - track_title}",
        typed: null,
        typedAt: null,
        suggestion: null,
      },
    ],
    [
      "ebook",
      "{}{title}",
      {
        code: "unknownWord",
        part: "{}",
        typed: null,
        typedAt: null,
        suggestion: null,
      },
    ],
    [
      "ebook",
      "{ - }{title}",
      {
        code: "unknownWord",
        part: "{ - }",
        typed: null,
        typedAt: null,
        suggestion: null,
      },
    ],
    ["ebook", "{number_}{title}", null],
    [
      "ebook",
      "{Vol_number}{title}",
      {
        code: "unknownWord",
        part: "{Vol_number}",
        typed: null,
        typedAt: null,
        suggestion: null,
      },
    ],
    [
      "ebook",
      "{author_sorte}{title}",
      {
        code: "unknownWord",
        part: "{author_sorte}",
        typed: "author_sorte",
        typedAt: 1,
        suggestion: "{author_sort}",
      },
    ],
    [
      "ebook",
      "{author_sor}{title}",
      {
        code: "unknownWord",
        part: "{author_sor}",
        typed: "author_sor",
        typedAt: 1,
        suggestion: "{author_sort}",
      },
    ],
    [
      "ebook",
      "{author_name}{title}",
      {
        code: "unknownWord",
        part: "{author_name}",
        typed: null,
        typedAt: null,
        suggestion: null,
      },
    ],
    [
      "ebook",
      "{author_title}{title}",
      {
        code: "unknownWord",
        part: "{author_title}",
        typed: null,
        typedAt: null,
        suggestion: null,
      },
    ],
    [
      "ebook",
      "{Buchtitel: titel}{title}",
      {
        code: "unknownWord",
        part: "{Buchtitel: titel}",
        typed: "titel",
        typedAt: 12,
        suggestion: "{title}",
      },
    ],
    [
      "ebook",
      "{subtitel titel}{title}",
      {
        code: "unknownWord",
        part: "{subtitel titel}",
        typed: "titel",
        typedAt: 10,
        suggestion: "{title}",
      },
    ],
    [
      "ebook",
      "{author__sort}{title}",
      {
        code: "unknownWord",
        part: "{author__sort}",
        typed: "author__sort",
        typedAt: 1,
        suggestion: "{author_sort}",
      },
    ],
    ["ebook", "{series_}{title}", null],
    ["ebook", "{_year}{title}", null],
    ["ebook", "{(year)}{title}", null],
    [
      "ebook",
      "{Vol. numbr}{title}",
      {
        code: "unknownWord",
        part: "{Vol. numbr}",
        typed: "numbr",
        typedAt: 6,
        suggestion: "{number}",
      },
    ],
    [
      "ebook",
      "{track_title}{title}",
      {
        code: "unknownWord",
        part: "{track_title}",
        typed: null,
        typedAt: null,
        suggestion: null,
      },
    ],
    ["ebook", "{Vol. number}{title}", null],
    ["ebook", "{Band number}{title}", null],
    ["ebook", "{numbers: number}{title}", null],
    ["ebook", "{track - title}", null],
    [
      "ebook",
      "{ - autor}{title}",
      {
        code: "unknownWord",
        part: "{ - autor}",
        typed: "autor",
        typedAt: 4,
        suggestion: "{author}",
      },
    ],
    [
      "ebook",
      "{Vol. autor}{title}",
      {
        code: "unknownWord",
        part: "{Vol. autor}",
        typed: "autor",
        typedAt: 6,
        suggestion: "{author}",
      },
    ],
    [
      "ebook",
      "{title year/}",
      { code: "slashInBraces", part: "{title year/}" },
    ],
    ["ebook", "{title year}", { code: "severalWords", part: "{title year}" }],
    ["ebook", "{series/}{title}", { code: "slashInBraces", part: "{series/}" }],
    [
      "ebook",
      "{autor}{title",
      {
        code: "unknownWord",
        part: "{autor}",
        typed: "autor",
        typedAt: 1,
        suggestion: "{author}",
      },
    ],
    ["ebook", "{author}", { code: "noTitle" }],
    ["tracks", "{author}/{title} {track}", { code: "noFolder" }],
    ["tracks", "{track}/{title}", { code: "noFolder" }],
    ["tracks", "{title}/{track_title}", { code: "noTrack" }],
    [
      "tracks",
      "{track}/{title}/{track}",
      { code: "trackBeforeFolder", part: "{track}" },
    ],
    [
      "tracks",
      "{title}{ - track_title}/{track}",
      { code: "trackBeforeFolder", part: "{track_title}" },
    ],
    ["tracks", "{title}/{track}{ - track_title}", null],
  ] as const)("checks %s %s", (kind, pattern, problem) =>
    expect(checkPattern(kind, pattern)).toEqual(problem),
  );
});

describe("naming tracks", () => {
  const files = (titles: string[]) =>
    trackParts(
      defaultPatterns.tracks,
      dune,
      titles.map((title) => ({ title })),
    ).files.map((parts) => parts.join("/"));

  it("does not repeat the number at a title's start", () => {
    expect(files(["01 - Chapter 1", "02_Chapter 2", "03", "1984"])).toEqual([
      "01 - Chapter 1",
      "02 - Chapter 2",
      "03",
      "04 - 1984",
    ]);
    expect(files(["1. Kapitel"])).toEqual(["01 - 1. Kapitel"]);
  });

  it("uses as many digits as the count of tracks has", () => {
    expect(files(Array(100).fill("A"))[0]).toBe("001 - A");
  });

  it("cuts the folder at the first part with the title", () => {
    expect(
      trackParts("{author}/{title}/{year}/{track}", dune, [{ title: "A" }]),
    ).toEqual({
      folder: ["Frank Herbert", "Dune Messiah"],
      files: [["1969", "01"]],
    });
  });
});

describe("layouts and words", () => {
  it("passes every layout", () => {
    for (const { id, patterns } of patternLayouts) {
      for (const kind of patternKinds) {
        expect(checkPattern(kind, patterns[kind])).toBeNull();
      }
      expect(layoutOfPatterns(patterns)).toBe(id);
    }
  });

  it("knows no layout for own patterns", () => {
    expect(
      layoutOfPatterns({ ...defaultPatterns, ebook: "{title}" }),
    ).toBeNull();
  });

  it("offers the track words only for several files", () => {
    expect(wordsOf("audiobook")).toEqual(wordsOf("ebook"));
    expect(wordsOf("tracks")).toEqual([
      ...wordsOf("ebook"),
      "track",
      "track_title",
    ]);
  });

  it.each([
    ["number - ", ["number"]],
    ["Vol_number", []],
    ["author__sort", []],
    ["series_, _year and (title)", ["series", "year", "title"]],
    ["track_title or author_sort", ["track_title", "author_sort"]],
    ["numbers, subtitle", []],
  ])("finds the words in %s", (text, words) =>
    expect(knownWords(text)).toEqual(words),
  );

  it("tells whether a pattern uses the series", () => {
    expect(usesSeries("{number - }{title}")).toBe(true);
    expect(usesSeries("{series}/{title}")).toBe(true);
    expect(usesSeries("series/{title}")).toBe(false);
  });
});
