import { expect, test } from "vitest";
import { type Chapter, chapterOnPage, hitChapter } from "./pages.ts";

const chapter = (title: string, fraction: number | null): Chapter => ({
  title,
  href: `${title}.xhtml`,
  depth: 0,
  fraction,
});

const introduction =
  "There are several editions of this ebook in the Project Gutenberg collection. Various characteristics of each ebook are listed to aid in selecting the preferred file.";
const contents = [
  chapter(introduction, 0),
  chapter("STAVE ONE.", 0.1),
  chapter("STAVE THREE.", 0.4),
  chapter("Scrooge’s Third Visitor", 0.5),
];

test("keeps a locator title that reads as a heading", () => {
  expect(hitChapter("Scrooge’s Third Visitor", contents, 0.45)).toBe(
    "Scrooge’s Third Visitor",
  );
});

test("takes the nearest short heading of the contents for a long locator title", () => {
  expect(hitChapter(introduction, contents, 0.45)).toBe("STAVE THREE.");
});

test("skips a long contents entry and gives nothing when no heading is near", () => {
  expect(hitChapter(introduction, contents, 0.05)).toBe(null);
});

test("gives nothing without a title and without a heading", () => {
  expect(hitChapter(null, [], 0.5)).toBe(null);
  expect(hitChapter(null, contents, null)).toBe(null);
  expect(hitChapter(null, [chapter("STAVE ONE.", 0.6)], 0.5)).toBe(null);
});

test("counts 80 characters as a heading and 81 as too long", () => {
  const eighty = "A".repeat(80);
  const eightyOne = "A".repeat(81);
  expect(hitChapter(eighty, contents, 0.45)).toBe(eighty);
  expect(hitChapter(eightyOne, contents, 0.45)).toBe("STAVE THREE.");
});

const entry = (href: string, fraction: number | null): Chapter => ({
  title: href,
  href,
  depth: 0,
  fraction,
});
const shared = [
  entry("one.xhtml#start", 0),
  entry("one.xhtml#ghost", null),
  entry("one.xhtml#spirit", null),
  entry("two.xhtml#end", 0.5),
];
const inOne = { href: "one.xhtml", fraction: 0.2 };

test("finds the chapter of a page among those that share its file", () => {
  const at = (ahead: string[]) =>
    chapterOnPage(shared, inOne, { href: "one.xhtml", ahead });
  expect(at(["ghost", "spirit", "end"])).toBe(0);
  expect(at(["spirit"])).toBe(1);
  expect(at([])).toBe(2);
});

test("counts a page before its file's first entry to the chapter before", () => {
  const ahead = ["start", "ghost", "spirit"];
  expect(chapterOnPage(shared, inOne, { href: "one.xhtml", ahead })).toBe(null);
  expect(
    chapterOnPage(
      shared,
      { href: "two.xhtml", fraction: 0.5 },
      { href: "two.xhtml", ahead: ["end"] },
    ),
  ).toBe(2);
});

test("counts a file without an entry to the last chapter before it", () => {
  const plate = { href: "plate.xhtml", fraction: 0.4 };
  expect(chapterOnPage(shared, plate, { href: "plate.xhtml", ahead: [] })).toBe(
    2,
  );
});

test("names no chapter of a shared file until the page has told", () => {
  expect(chapterOnPage(shared, inOne, null)).toBe(null);
  expect(chapterOnPage(shared, inOne, { href: "one.xhtml" })).toBe(null);
  expect(chapterOnPage(shared, inOne, { href: "two.xhtml", ahead: [] })).toBe(
    null,
  );
  expect(
    chapterOnPage(shared, { href: "two.xhtml", fraction: 0.6 }, null),
  ).toBe(3);
});

test("goes by the fraction alone where no page is known", () => {
  const shown = { href: "one.xhtml", ahead: ["spirit"] };
  expect(chapterOnPage(shared, { fraction: 0.2 }, shown)).toBe(null);
  expect(chapterOnPage(shared, { fraction: 0.7 }, shown)).toBe(3);
});

test("finds the chapter of a PDF's page, also with two on one page", () => {
  const outline = [entry("0", 0), entry("4", 0.4), entry("4", 0.4)];
  expect(chapterOnPage(outline, { href: "4", fraction: 0.4 }, null)).toBe(2);
  expect(chapterOnPage(outline, { href: "6", fraction: 0.6 }, null)).toBe(2);
  expect(chapterOnPage(outline, { fraction: 0.1 }, null)).toBe(0);
});
