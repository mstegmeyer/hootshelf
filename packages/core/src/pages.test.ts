import { describe, expect, test } from "vitest";
import {
  certainChapterAt,
  chapterAtFraction,
  isAtEnd,
  mapContents,
  pageAt,
  pagesLeftInChapter,
  percentAt,
  positionAt,
  progressionAt,
  shownPages,
  startFractionFromProgress,
  startTarget,
} from "./pages.ts";
import { reachedPercent } from "./percent.ts";

const positions = [
  { href: "text/cover.xhtml", fraction: 0 },
  { href: "text/ch1.xhtml", fraction: 0.1 },
  { href: "text/ch1.xhtml", fraction: 0.3 },
  { href: "text/ch2.xhtml", fraction: 0.5 },
  { href: "text/ch2.xhtml", fraction: 0.75 },
];
const contents = [
  { href: "text/cover.xhtml", title: "Cover" },
  {
    href: "text/ch1.xhtml",
    title: "Arrivals",
    children: [{ href: "text/ch1.xhtml#harbour", title: "The Harbour" }],
  },
  { href: "text/ch2.xhtml#start", title: "The Ferry" },
  { href: "text/notes.xhtml", title: "Notes" },
];
// The mockup's book: chapter B runs from page 193 to 220, C starts on 221.
const book = [
  { title: "A", href: "a.xhtml", depth: 0, fraction: 0 },
  { title: "B", href: "b.xhtml", depth: 0, fraction: 0.4 },
  { title: "C", href: "c.xhtml", depth: 0, fraction: 0.459 },
];

test("places each file's first contents entry at its first position", () => {
  expect(mapContents(contents, positions)).toEqual([
    { title: "Cover", href: "text/cover.xhtml", depth: 0, fraction: 0 },
    { title: "Arrivals", href: "text/ch1.xhtml", depth: 0, fraction: 0.1 },
    {
      title: "The Harbour",
      href: "text/ch1.xhtml#harbour",
      depth: 1,
      fraction: null,
    },
    {
      title: "The Ferry",
      href: "text/ch2.xhtml#start",
      depth: 0,
      fraction: 0.5,
    },
    { title: "Notes", href: "text/notes.xhtml", depth: 0, fraction: null },
  ]);
});
test("leaves out entries without a title and keeps their children", () => {
  expect(
    mapContents(
      [
        {
          href: "text/ch1.xhtml",
          title: " ",
          children: [{ href: "text/ch2.xhtml", title: "B" }],
        },
      ],
      positions,
    ),
  ).toEqual([{ title: "B", href: "text/ch2.xhtml", depth: 0, fraction: 0.5 }]);
});
test("turns a fraction into a page of the library's page count", () => {
  expect([
    pageAt(0, 480),
    pageAt(0.44, 480),
    pageAt(0.9999, 480),
    pageAt(1, 480),
    pageAt(0.5, 1),
    // Never beyond the page count, even past the end or with few pages.
    pageAt(1.2, 12),
    pageAt(1, 2),
  ]).toEqual([1, 212, 480, 480, 1, 12, 2]);
  expect([percentAt(0), percentAt(0.444), percentAt(1)]).toEqual([0, 44, 100]);
});
test("gives a page the percent the book page shows for it", () => {
  for (const pageCount of [1, 7, 44, 404, 1000]) {
    for (let page = 1; page <= pageCount; page += 1) {
      const start = (page - 1) / pageCount;
      expect(percentAt(start, pageCount)).toBe(
        reachedPercent({ page, time: null }, { pageCount, duration: null }),
      );
    }
  }
  expect(percentAt(10 / 404, 404)).toBe(3);
});
test("finds the chapter by its start", () => {
  const chapters = mapContents(contents, positions);
  expect([
    chapterAtFraction(chapters, 0.05),
    chapterAtFraction(chapters, 0.3),
    chapterAtFraction(chapters, 0.5),
    chapterAtFraction(chapters, 0.99),
  ]).toEqual([0, 1, 3, 3]);
  expect(chapterAtFraction(book.slice(1), 0.2)).toBe(null);
});
describe("pagesLeftInChapter", () => {
  test("counts to the next entry, this page included", () =>
    expect(pagesLeftInChapter(book, 0.44, 480)).toBe(9));
  test("says 1 on the chapter's last page", () =>
    expect(pagesLeftInChapter(book, 0.4575, 480)).toBe(1));
  test("counts to the book's end in the last chapter", () =>
    expect(pagesLeftInChapter(book, 0.99, 480)).toBe(5));
  test("counts to the first entry before it", () =>
    expect(pagesLeftInChapter(book.slice(1), 0.2, 480)).toBe(96));
  test("gives up where the next entry points inside a file", () =>
    expect(pagesLeftInChapter(mapContents(contents, positions), 0.2, 480)).toBe(
      null,
    ));
});
test("shows the visible pages in two columns and the first in one", () => {
  expect(shownPages({ start: 0.44, end: 0.4435 }, 480, 2)).toEqual({
    first: 212,
    last: 213,
  });
  expect(shownPages({ start: 0.44, end: 213 / 480 }, 480, 2)).toEqual({
    first: 212,
    last: 213,
  });
  expect(shownPages({ start: 0.44, end: 0.4435 }, 480, 1)).toEqual({
    first: 212,
    last: 212,
  });
  expect(shownPages({ start: 0.998, end: 1 }, 480, 2)).toEqual({
    first: 480,
    last: 480,
  });
});
test("knows when the last page is shown", () => {
  expect([
    isAtEnd({ end: 1 }),
    isAtEnd({ end: 0.9999995 }),
    isAtEnd({ end: 0.998 }),
  ]).toEqual([true, true, false]);
});
test("finds the position at a fraction", () => {
  expect([
    positionAt(positions, 0),
    positionAt(positions, 0.05),
    positionAt(positions, 0.6),
    positionAt(positions, 1),
  ]).toEqual([0, 0, 3, 4]);
});
test("finds how far into its file a fraction lies", () => {
  const at = (fraction: number) => progressionAt(positions, fraction);
  expect(at(0)).toBe(0);
  expect(at(0.2)).toBeCloseTo(0.25);
  expect(at(0.4)).toBeCloseTo(0.75);
  expect(at(0.625)).toBeCloseTo(0.25);
  expect(at(1)).toBe(1);
});
test("opens a file whose saved place is gone at the same fraction", () => {
  expect(
    startTarget({ href: "text/ch2.xhtml", fraction: 0.6 }, positions),
  ).toBe("locator");
  expect(
    startTarget({ href: "text/ch1.xhtml#harbour", fraction: 0.2 }, positions),
  ).toBe("locator");
  expect(
    startTarget({ href: "OEBPS/part2.xhtml", fraction: 0.6 }, positions),
  ).toBe(3);
  expect(startTarget({ href: null, fraction: 0.6 }, positions)).toBe(3);
});

test("counts a page boundary as the page that starts there", () => {
  expect([
    pageAt(15 / 44, 44),
    pageAt(1 / 49, 49),
    pageAt(29 / 100, 100),
  ]).toEqual([16, 2, 30]);
});

test("derives a start fraction from logged page progress", () => {
  expect(startFractionFromProgress(null, 200)).toBeNull();
  expect(startFractionFromProgress(50, null)).toBeNull();
  expect(startFractionFromProgress(1, 200)).toBeNull();
  expect(startFractionFromProgress(200, 200)).toBeNull();
  expect(startFractionFromProgress(51, 200)).toBeCloseTo(0.25);
});

test("names a chapter only when its file holds no other contents entry", () => {
  const chapters = mapContents(
    [
      { href: "one.html", title: "One" },
      { href: "rest.html#two", title: "Two" },
      { href: "rest.html#three", title: "Three" },
    ],
    [
      { href: "one.html", fraction: 0 },
      { href: "rest.html", fraction: 0.5 },
    ],
  );
  expect(certainChapterAt(chapters, 0.2)).toBe("One");
  expect(certainChapterAt(chapters, 0.7)).toBeUndefined();
});
