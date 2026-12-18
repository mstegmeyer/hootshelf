import { expect, test } from "vitest";
import { isAtEnd, shownPages } from "./pages.ts";
import {
  outlineChapters,
  pageOfReadiumPosition,
  parsePdfPage,
  pdfFraction,
  pdfLocator,
  pdfPageAt,
  pdfRange,
  pdfStartPage,
  readiumOutline,
} from "./pdf-pages.ts";

test("names a page by its index and reads only this file's pages back", () => {
  expect(pdfLocator(41)).toBe("41");
  expect(
    ["41", "0", "44", "-1", "4.5", "", '{"href":"ch1.xhtml"}'].map((locator) =>
      parsePdfPage(locator, 44),
    ),
  ).toEqual([41, 0, null, null, null, null, null]);
});

test("turns a page into the fraction of the file and back", () => {
  expect(pdfFraction(15, 44)).toBe(15 / 44);
  expect(
    [0, 1, 15, 30, 43].map((page) => pdfPageAt(pdfFraction(page, 44), 44)),
  ).toEqual([0, 1, 15, 30, 43]);
  expect([pdfPageAt(0, 44), pdfPageAt(0.999, 44), pdfPageAt(1, 44)]).toEqual([
    0, 43, 43,
  ]);
});

test("opens a replaced file without the saved page at the same fraction", () => {
  expect(pdfStartPage({ locator: "41", fraction: 41 / 44 }, 44)).toBe(41);
  expect(pdfStartPage({ locator: "41", fraction: 41 / 44 }, 22)).toBe(20);
  expect(pdfStartPage({ locator: "31", fraction: 31 / 44 }, 19)).toBe(13);
  expect(pdfStartPage({ locator: "junk", fraction: 0.5 }, 10)).toBe(5);
});

test("shows a spread's pages in the footer and ends on the last one", () => {
  expect(shownPages(pdfRange(15, 16, 44), 44, 2)).toEqual({
    first: 16,
    last: 17,
  });
  expect(shownPages(pdfRange(0, 0, 44), 44, 2)).toEqual({ first: 1, last: 1 });
  expect(shownPages(pdfRange(30, 30, 44), 44, 1)).toEqual({
    first: 31,
    last: 31,
  });
  expect([
    isAtEnd(pdfRange(41, 42, 44)),
    isAtEnd(pdfRange(43, 43, 44)),
  ]).toEqual([false, true]);
});

test("lists the outline with its pages, in order and depth", () => {
  expect(
    outlineChapters(
      [
        { title: "Cover", page: 0, children: [] },
        {
          title: "Part One",
          children: [
            {
              title: "The Harbour",
              page: 4,
              children: [{ title: " The\nQuay ", page: 6, children: [] }],
            },
            { title: "Night Crossing", page: 4, children: [] },
          ],
        },
        {
          title: "  ",
          page: 9,
          children: [{ title: "Lights", page: 9, children: [] }],
        },
        { title: "Lost", page: 44, children: [] },
        { title: "Nowhere", children: [{ title: "", children: [] }] },
      ],
      44,
    ),
  ).toEqual([
    { title: "Cover", href: "0", depth: 0, fraction: 0 },
    { title: "Part One", href: "4", depth: 0, fraction: 4 / 44 },
    { title: "The Harbour", href: "4", depth: 1, fraction: 4 / 44 },
    { title: "The Quay", href: "6", depth: 2, fraction: 6 / 44 },
    { title: "Night Crossing", href: "4", depth: 1, fraction: 4 / 44 },
    { title: "Lights", href: "9", depth: 0, fraction: 9 / 44 },
  ]);
});

test("reads the page of a location the Android navigator reports", () => {
  expect(
    [1, 2, 3, 13, 14].map((position) => pageOfReadiumPosition(position, 12)),
  ).toEqual([null, 0, 1, 11, 11]);
});

test("turns Readium's contents of a PDF into outline entries", () => {
  expect(
    readiumOutline([
      {
        href: "publication.pdf#page=5",
        title: "Part",
        children: [{ href: "publication.pdf#page=7", title: "Chapter" }],
      },
      { href: "publication.pdf", title: "No page" },
    ]),
  ).toEqual([
    {
      title: "Part",
      page: 4,
      children: [{ title: "Chapter", page: 6, children: [] }],
    },
    { title: "No page", children: [] },
  ]);
});
