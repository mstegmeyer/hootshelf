import { describe, expect, test } from "vitest";
import type { Mark } from "./marks.ts";
import { epubMarkLocator, markOnPage, showsPlace } from "./reader-marks.ts";

const files = [
  { href: "OEBPS/one.xhtml", fraction: 0.5 },
  { href: "OEBPS/two.xhtml", fraction: 0.9 },
];

const place = {
  locator: JSON.stringify({
    href: "OEBPS/one.xhtml",
    type: "application/xhtml+xml",
    locations: { progression: 0.25, totalProgression: 0.5 },
  }),
};

const shown = {
  href: "OEBPS/one.xhtml",
  progression: 0.25,
  before: "The night was over. ",
  text: "The ferry left at noon.",
  after: " Nobody waved.",
  from: 400,
  length: 1000,
};

const marked = (locator: string): Mark => ({
  id: "m",
  bookId: "b",
  fileId: "f",
  format: "epub",
  locator,
  time: null,
  duration: null,
  note: null,
  found: true,
  kind: "bookmark",
  colour: null,
  shared: false,
  createdAt: 0,
  updatedAt: 0,
});

describe("a bookmark on an EPUB's page", () => {
  test("is found on the page it was set on, not on the one before", () => {
    const mark = marked(epubMarkLocator(files, place, shown, "One"));
    expect(markOnPage([mark], place, shown)).toBe(mark);
    expect(
      markOnPage([mark], place, {
        ...shown,
        before: "",
        text: "The night was over.",
        after: " The ferry left at noon.",
      }),
    ).toBeUndefined();
  });

  test("counts the text before it, not the screens", () => {
    const { locations } = JSON.parse(
      epubMarkLocator(files, place, shown, "One"),
    );
    expect(locations.totalProgression).toBeCloseTo(0.66);
    expect(locations).toMatchObject({ progression: 0.4, byText: true });
  });

  test("on a page without text goes by its place", () => {
    const empty = { ...shown, before: "", text: "", after: "" };
    const mark = marked(epubMarkLocator(files, place, empty, undefined));
    expect(markOnPage([mark], place, empty)).toBe(mark);
    const { locations } = JSON.parse(mark.locator);
    expect(locations.progression).toBe(0.25);
    expect(locations.totalProgression).toBeCloseTo(0.66);
  });

  test("is not looked for in the text of another file", () => {
    const mark = marked(epubMarkLocator(files, place, shown, "One"));
    expect(
      markOnPage([mark], place, { ...shown, href: "OEBPS/two.xhtml" }),
    ).toBeUndefined();
  });
});

test("the text of the page before does not go with the new place", () => {
  expect(showsPlace(place, shown)).toBe(true);
  expect(showsPlace(place, { ...shown, progression: 0.2 })).toBe(false);
  expect(showsPlace(place, { ...shown, href: "OEBPS/two.xhtml" })).toBe(false);
});
