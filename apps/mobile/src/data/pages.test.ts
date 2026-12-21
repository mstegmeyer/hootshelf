import { expect, test } from "vitest";
import { type Chapter, hitChapter } from "./pages.ts";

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
