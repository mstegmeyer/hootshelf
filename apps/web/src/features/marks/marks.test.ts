import { describe, expect, it } from "vitest";
import { isOnPage, type Mark, markPlace, sortMarks } from "./marks";

const mark = (patch: Partial<Mark>): Mark => ({
  id: "m",
  bookId: "b",
  fileId: "f",
  format: "epub",
  locator: "",
  time: null,
  duration: null,
  note: null,
  found: true,
  createdAt: 0,
  updatedAt: 0,
  ...patch,
});

const epub = (href: string, highlight: string, total: number) =>
  mark({
    id: highlight,
    locator: JSON.stringify({
      href,
      type: "application/xhtml+xml",
      locations: { progression: 0.5, totalProgression: total },
      text: { before: "", highlight, after: "" },
    }),
  });

const page = {
  href: "OEBPS/one.xhtml",
  text: "First page. Second page. Third page.",
  from: 12,
  to: 24,
  progression: 0.4,
  size: 0.2,
};

describe("isOnPage", () => {
  it("is true where the bookmark's text starts on the page", () => {
    expect(
      isOnPage(epub("OEBPS/one.xhtml", "second page. Third", 0), page),
    ).toBe(true);
  });

  it("is false for another page, chapter or a lost place", () => {
    expect(isOnPage(epub("OEBPS/one.xhtml", "First page", 0), page)).toBe(
      false,
    );
    expect(isOnPage(epub("OEBPS/two.xhtml", "Second page", 0), page)).toBe(
      false,
    );
    expect(
      isOnPage({ ...epub("OEBPS/one.xhtml", "Second", 0), found: false }, page),
    ).toBe(false);
  });

  it("goes by the place for a page without text", () => {
    expect(isOnPage(epub("OEBPS/one.xhtml", "", 0), page)).toBe(true);
    expect(
      isOnPage(epub("OEBPS/one.xhtml", "", 0), { ...page, progression: 0.6 }),
    ).toBe(false);
  });
});

describe("sortMarks", () => {
  it("lists them as they come in the book, lost ones apart", () => {
    const late = epub("b", "late", 0.9);
    const early = epub("a", "early", 0.1);
    const lost = { ...epub("a", "lost", 0), found: false };
    const second = mark({ id: "p2", format: "pdf", locator: "11" });
    const first = mark({ id: "p1", format: "pdf", locator: "2" });
    const moment = mark({ id: "t", format: "audio", time: 5 });
    const { found, earlier } = sortMarks([
      late,
      second,
      lost,
      moment,
      early,
      first,
    ]);
    expect(found.map((m) => m.id)).toEqual(["early", "late", "t", "p1", "p2"]);
    expect(earlier.map((m) => m.id)).toEqual(["lost"]);
  });
});

describe("markPlace", () => {
  it("reads each format's place", () => {
    expect(markPlace(epub("a", "text", 0.5))).toMatchObject({ format: "epub" });
    expect(markPlace(mark({ format: "pdf", locator: "11" }))).toEqual({
      format: "pdf",
      index: 11,
    });
    expect(
      markPlace(
        mark({ format: "audio", locator: '{"title":"One","time":2000}' }),
      ),
    ).toEqual({ format: "audio", title: "One", time: 2000 });
    expect(markPlace(mark({ format: "audio", locator: "?" }))).toBeNull();
  });
});
