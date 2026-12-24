import { describe, expect, test } from "vitest";
import {
  bookRangeOf,
  buildReadiumLocator,
  chapterIndexOf,
  flattenToc,
  normalizeHref,
  parseReadiumLocator,
  resolveStartLocation,
} from "./locator";

describe("normalizeHref", () => {
  test("strips leading slashes and fragments", () => {
    expect(normalizeHref("/OEBPS/text/ch1.xhtml#p2")).toBe(
      "OEBPS/text/ch1.xhtml",
    );
    expect(normalizeHref("text/ch1.xhtml")).toBe("text/ch1.xhtml");
    expect(normalizeHref("text/ch%201.xhtml#top")).toBe("text/ch 1.xhtml");
  });
});

describe("buildReadiumLocator and parseReadiumLocator", () => {
  test("round-trips a Readium locator without text", () => {
    const json = buildReadiumLocator({
      href: "/OEBPS/text/ch2.xhtml",
      title: "Chapter 2",
      progression: 0.4,
      totalProgression: 0.65,
    });
    const parsed = parseReadiumLocator(json);
    expect(parsed).toEqual({
      href: "OEBPS/text/ch2.xhtml",
      type: "application/xhtml+xml",
      title: "Chapter 2",
      locations: {
        progression: 0.4,
        totalProgression: 0.65,
      },
    });
    expect(JSON.parse(json)).not.toHaveProperty("text");
  });

  test("rejects malformed or empty locators", () => {
    expect(parseReadiumLocator("not json")).toBeNull();
    expect(parseReadiumLocator("{}")).toBeNull();
    expect(parseReadiumLocator('{"href":""}')).toBeNull();
    expect(parseReadiumLocator("[]")).toBeNull();
  });

  test("clamps out-of-range progressions", () => {
    const parsed = parseReadiumLocator(
      JSON.stringify({
        href: "ch1.xhtml",
        locations: { progression: 1.5, totalProgression: -0.2 },
      }),
    );
    expect(parsed?.locations).toEqual({
      progression: 1,
      totalProgression: 0,
    });
  });
});

describe("resolveStartLocation", () => {
  const sections = [
    "OEBPS/text/cover.xhtml",
    "OEBPS/text/ch1.xhtml",
    "OEBPS/text/ch2.xhtml",
  ];

  test("opens at the matching section and progression from a Readium locator", () => {
    const locator = JSON.stringify({
      href: "/OEBPS/text/ch2.xhtml",
      type: "application/xhtml+xml",
      locations: { progression: 0.35, totalProgression: 0.7 },
    });
    expect(
      resolveStartLocation({ locator, fraction: 0.7 }, null, sections),
    ).toEqual({ kind: "section", index: 2, progression: 0.35 });
  });

  test("goes by share after KOReader, whose position has no locator", () => {
    expect(
      resolveStartLocation(
        { locator: "koreader", fraction: 0.4 },
        null,
        sections,
      ),
    ).toEqual({ kind: "fraction", fraction: 0.4 });
  });

  test("uses the href when it has a fragment and no progression", () => {
    const locator = JSON.stringify({
      href: "OEBPS/text/ch1.xhtml#sec-2",
      type: "application/xhtml+xml",
    });
    expect(
      resolveStartLocation({ locator, fraction: 0.2 }, null, sections),
    ).toEqual({ kind: "href", href: "OEBPS/text/ch1.xhtml#sec-2" });
  });

  test("falls back to totalProgression when the saved href is not in the book", () => {
    const locator = JSON.stringify({
      href: "other/chapter.xhtml",
      type: "application/xhtml+xml",
      locations: { totalProgression: 0.55 },
    });
    expect(
      resolveStartLocation({ locator, fraction: 0.4 }, null, sections),
    ).toEqual({ kind: "fraction", fraction: 0.55 });
  });

  test("falls back to the logged page fraction when no saved position exists", () => {
    expect(resolveStartLocation(null, 0.25, sections)).toEqual({
      kind: "fraction",
      fraction: 0.25,
    });
  });

  test("starts at the beginning when neither position nor progress exists", () => {
    expect(resolveStartLocation(null, null, sections)).toEqual({
      kind: "start",
    });
  });
});

describe("bookRangeOf", () => {
  const files = [
    { href: "OEBPS/plate.xhtml", fraction: 0 },
    { href: "OEBPS/one.xhtml", fraction: 0.2 },
    { href: "OEBPS/two.xhtml", fraction: 0.7 },
  ];
  const text = "x".repeat(1000);

  test("goes by the text before the page, whatever the screen shows of it", () => {
    const screen = { progression: 0.6, size: 0.1 };
    const page = { text, from: 500, to: 700 };
    const range = bookRangeOf(files, "OEBPS/one.xhtml", page, screen);
    expect(range.start).toBeCloseTo(0.45);
    expect(range.end).toBeCloseTo(0.55);
    expect(range).toMatchObject({ share: 0.5, progression: 0.6 });
  });

  test("goes by the screen in a file without text", () => {
    const screen = { progression: 0.5, size: 0.5 };
    const page = { text: "", from: 0, to: 0 };
    expect(bookRangeOf(files, "OEBPS/plate.xhtml", page, screen)).toEqual({
      start: 0.1,
      end: 0.2,
      share: 0.5,
      progression: 0.5,
    });
  });
});

describe("flattenToc", () => {
  test("maps foliate-js TOC items into shared Chapter entries", () => {
    const chapters = flattenToc(
      [
        {
          label: "Part 1",
          href: "OEBPS/text/ch1.xhtml",
          subitems: [{ label: "Section 1.1", href: "OEBPS/text/ch1.xhtml#s1" }],
        },
        { label: "Part 2", href: "OEBPS/text/ch2.xhtml" },
      ],
      [
        { href: "OEBPS/text/ch1.xhtml", fraction: 0 },
        { href: "OEBPS/text/ch2.xhtml", fraction: 0.4 },
      ],
    );
    expect(chapters).toEqual([
      {
        title: "Part 1",
        href: "OEBPS/text/ch1.xhtml",
        depth: 0,
        fraction: 0,
      },
      {
        title: "Section 1.1",
        href: "OEBPS/text/ch1.xhtml#s1",
        depth: 1,
        fraction: null,
      },
      {
        title: "Part 2",
        href: "OEBPS/text/ch2.xhtml",
        depth: 0,
        fraction: 0.4,
      },
    ]);
  });
});

test("finds foliate-js's contents entry among the chapters", () => {
  const toc = [
    { label: "Preface", href: "/OEBPS/book.xhtml" },
    { label: " ", href: "OEBPS/book.xhtml#plate" },
    { label: " Stave One ", href: "OEBPS/book.xhtml#one" },
    { label: "Marley's Ghost", href: "OEBPS/book.xhtml#one" },
  ];
  const chapters = flattenToc(toc, [{ href: "OEBPS/book.xhtml", fraction: 0 }]);
  expect(toc.map((entry) => chapterIndexOf(chapters, entry))).toEqual([
    0,
    null,
    1,
    2,
  ]);
  expect(chapterIndexOf(chapters, undefined)).toBe(null);
});
