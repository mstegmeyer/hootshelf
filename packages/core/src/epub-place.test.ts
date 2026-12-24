import { describe, expect, it } from "vitest";
import { epubLocator, fileMarks, totalAt } from "./epub-place.ts";
import { pageAt } from "./pages.ts";

// A Christmas Carol: a tiny cover file, the text, a last stave and the licence.
const carol = fileMarks([
  { href: "OEBPS/cover.xhtml", size: 593 },
  { href: "OEBPS/carol-0.xhtml", size: 186_088 },
  { href: "OEBPS/carol-1.xhtml", size: 18_822 },
  { href: "OEBPS/carol-2.xhtml", size: 20_205 },
]);

describe("fileMarks", () => {
  it("starts each file where those before it end, by their sizes", () => {
    expect(
      fileMarks([
        { href: "one.xhtml", size: 100 },
        { href: "aside.xhtml", size: 0 },
        { href: "two.xhtml", size: 300 },
      ]),
    ).toEqual([
      { href: "one.xhtml", fraction: 0 },
      { href: "aside.xhtml", fraction: 0.25 },
      { href: "two.xhtml", fraction: 0.25 },
    ]);
  });

  it("puts everything at the beginning of a book without content", () => {
    expect(fileMarks([{ href: "one.xhtml", size: 0 }])).toEqual([
      { href: "one.xhtml", fraction: 0 },
    ]);
  });
});

describe("totalAt", () => {
  it("adds the share of the file's text to where the file starts", () => {
    const at = (href: string, share: number) =>
      pageAt(totalAt(carol, href, share) ?? Number.NaN, 118);
    expect([
      at("OEBPS/cover.xhtml", 0),
      at("OEBPS/carol-0.xhtml", 0),
      at("OEBPS/carol-0.xhtml", 0.5),
      at("OEBPS/carol-1.xhtml", 0),
      at("OEBPS/carol-2.xhtml", 1),
    ]).toEqual([1, 1, 49, 98, 118]);
  });

  it("knows a file however its address is written", () => {
    const files = fileMarks([
      { href: "a.xhtml", size: 1 },
      { href: "OEBPS/part two.xhtml", size: 1 },
    ]);
    expect(totalAt(files, "/OEBPS/part%20two.xhtml#ghost", 0)).toBe(0.5);
  });

  it("takes a file with several positions as a whole", () => {
    const positions = [
      { href: "a.xhtml", fraction: 0 },
      { href: "a.xhtml", fraction: 0.2 },
      { href: "b.xhtml", fraction: 0.4 },
    ];
    expect(totalAt(positions, "a.xhtml", 0.5)).toBe(0.2);
    expect(totalAt(positions, "b.xhtml", 1)).toBe(1);
  });

  it("stays within the file and has nothing for one not in the book", () => {
    expect(totalAt(carol, "OEBPS/carol-2.xhtml", 1.2)).toBe(1);
    expect(totalAt(carol, "OEBPS/other.xhtml", 0.5)).toBeNull();
  });
});

describe("epubLocator", () => {
  const quote = { before: "", highlight: "Marley was dead", after: "" };

  it("keeps the passage with its share of the file and of the book", () => {
    const locator = epubLocator(carol, {
      href: "OEBPS/carol-1.xhtml",
      title: "Stave Five",
      share: 0.5,
      quote,
    });
    expect(JSON.parse(locator)).toEqual({
      href: "OEBPS/carol-1.xhtml",
      type: "application/xhtml+xml",
      title: "Stave Five",
      locations: {
        progression: 0.5,
        totalProgression: totalAt(carol, "OEBPS/carol-1.xhtml", 0.5),
        byText: true,
      },
      text: quote,
    });
  });

  it("keeps a page without text by its place on the screen", () => {
    const { locations } = JSON.parse(
      epubLocator(carol, {
        href: "OEBPS/carol-1.xhtml",
        title: undefined,
        share: 0.5,
        progression: 0.6,
        quote: { before: "", highlight: "", after: "" },
      }),
    );
    expect(locations.progression).toBe(0.6);
    expect(locations.totalProgression).toBe(
      totalAt(carol, "OEBPS/carol-1.xhtml", 0.5),
    );
  });
});
