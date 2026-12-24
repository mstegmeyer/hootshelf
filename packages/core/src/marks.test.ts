import { describe, expect, it, test } from "vitest";
import {
  excerpt,
  findQuote,
  isOnPage,
  isSamePassage,
  markAtMoment,
  markPlace,
  pageQuote,
  parseAudioPlace,
  parseEpubPlace,
  quoteAt,
  quoteOnPage,
  sameRecording,
  sortMarks,
} from "./marks.ts";

const quote = (highlight: string, before = "", after = "") => ({
  before,
  highlight,
  after,
});

const found = (text: string, of: ReturnType<typeof quote>) => {
  const at = findQuote(text, of);
  return at && text.slice(at.start, at.end);
};

describe("findQuote", () => {
  it("ignores white space, soft hyphens and case", () => {
    expect(found("Oh, my\ndear!", quote("my dear"))).toBe("my\ndear");
    expect(found("extra\u00adordinary", quote("extraordinary"))).toBe(
      "extra\u00adordinary",
    );
    expect(found("every secret", quote("EVERY SECRET"))).toBe("every secret");
    expect(found("redyellow", quote("red\nyellow"))).toBe("redyellow");
  });

  it("lets the text around it decide between repeats", () => {
    const text = "In May it rained. In June it rained. In July it rained.";
    expect(
      findQuote(text, quote("it rained", "In June ", ". In July"))?.start,
    ).toBe(text.indexOf("it rained", 20));
  });

  it("is null for a text that is not there, and for an empty one", () => {
    expect(findQuote("Some text", quote("other"))).toBeNull();
    expect(findQuote("Some text", quote(" "))).toBeNull();
  });

  it("keeps to the characters of the text where lower case is longer", () => {
    expect(found("İstanbul today", quote("today"))).toBe("today");
  });
});

describe("quoteAt", () => {
  it("cuts the text around at whole words", () => {
    const text = `${"word ".repeat(60)}HERE ${"next ".repeat(60)}`;
    const start = text.indexOf("HERE");
    const { before, highlight, after } = quoteAt(text, start, start + 4);
    expect(highlight).toBe("HERE");
    expect(before.startsWith("word")).toBe(true);
    expect(before.length).toBeLessThanOrEqual(200);
    expect(after.endsWith("nex")).toBe(false);
    expect(after.length).toBeLessThanOrEqual(200);
  });
});

describe("pageQuote", () => {
  it("is the first hundred characters of the page", () => {
    const text = `Before.\n\n  ${"a".repeat(150)}`;
    const at = pageQuote(text, 7, text.length);
    expect(at?.start).toBe(text.indexOf("a".repeat(150)));
    expect(at?.quote.highlight).toBe("a".repeat(100));
  });

  it("stops at the end of the page, and is null on one without text", () => {
    expect(pageQuote("one two three", 4, 7)?.quote.highlight).toBe("two");
    expect(pageQuote("one \n two", 3, 6)).toBeNull();
  });
});

describe("quoteOnPage", () => {
  const page = {
    before: "The page before ends here. ",
    highlight: "This page starts and goes on. ",
    after: "The next page has this.",
  };

  it("is true for a passage that starts on the page", () => {
    expect(quoteOnPage(page, quote("starts and goes on. The next"))).toBe(true);
  });

  it("is false for one that starts before or after it", () => {
    expect(quoteOnPage(page, quote("ends here. This page"))).toBe(false);
    expect(quoteOnPage(page, quote("The next page"))).toBe(false);
  });
});

describe("places", () => {
  const place = {
    href: "OEBPS/one.xhtml",
    type: "application/xhtml+xml",
    title: "One",
    locations: { progression: 0.5, totalProgression: 0.1 },
    text: quote("here"),
  };

  it("reads an e-book's and an audiobook's place", () => {
    expect(parseEpubPlace(JSON.stringify(place))).toEqual(place);
    expect(parseAudioPlace('{"title":"One","time":5}')).toEqual({
      title: "One",
      time: 5,
    });
  });

  it("is null for anything else", () => {
    for (const bad of ["", "[]", "12", '{"href":"a"}', '{"time":-1}']) {
      expect(parseEpubPlace(bad)).toBeNull();
      expect(parseAudioPlace(bad)).toBeNull();
    }
  });
});

describe("excerpt", () => {
  it("is the passage on one line", () => {
    expect(excerpt("  It is a\ntruth\u00ad. ")).toBe("It is a truth.");
  });
});

test("finds the bookmark a second press at the same moment means", () => {
  const set = { time: 36_900, found: true };
  const earlierFile = { time: 90_000, found: false };
  expect(markAtMoment([set, earlierFile], 36_900)).toBe(set);
  expect(markAtMoment([set, earlierFile], 37_899)).toBe(set);
  expect(markAtMoment([set, earlierFile], 37_900)).toBeUndefined();
  expect(markAtMoment([set, earlierFile], 90_000)).toBeUndefined();
});

describe("sameRecording", () => {
  it("allows two seconds", () => {
    expect(sameRecording(60_000, 62_000)).toBe(true);
    expect(sameRecording(60_000, 57_999)).toBe(false);
    expect(sameRecording(null, 60_000)).toBe(false);
  });
});

type Row = {
  id: string;
  format: string;
  locator: string;
  time: number | null;
  found: boolean;
};

const mark = (patch: Partial<Row>): Row => ({
  id: "m",
  format: "epub",
  locator: "",
  time: null,
  found: true,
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
  it("orders passages of one page by where they are in the chapter", () => {
    const passage = (id: string, progression: number) => ({
      id,
      format: "epub",
      time: null,
      found: true,
      locator: JSON.stringify({
        href: "a",
        type: "application/xhtml+xml",
        locations: { progression, totalProgression: 0.5 },
        text: { before: "", highlight: id, after: "" },
      }),
    });
    const { found } = sortMarks([passage("b", 0.6), passage("a", 0.4)]);
    expect(found.map((mark) => mark.id)).toEqual(["a", "b"]);
  });

  it("orders one file by the place in it, however its readers count", () => {
    const at = (
      id: string,
      href: string,
      progression: number,
      totalProgression: number,
    ) => ({
      id,
      format: "epub",
      time: null,
      found: true,
      locator: JSON.stringify({
        href,
        type: "application/xhtml+xml",
        locations: { progression, totalProgression },
        text: { before: "", highlight: id, after: "" },
      }),
    });
    const { found } = sortMarks([
      at("phone bookmark", "OEBPS/two.xhtml", 0.03, 0.0603),
      at("web", "OEBPS/two.xhtml", 0.028, 0.0691),
      at("phone", "/OEBPS/two.xhtml", 0.045, 0.0668),
      at("next file", "OEBPS/three.xhtml", 0, 0.07),
      at("web bookmark", "OEBPS/two.xhtml", 0.5, 0.09),
      at("file before", "OEBPS/one.xhtml", 0.9, 0.05),
    ]);
    expect(found.map((mark) => mark.id)).toEqual([
      "file before",
      "web",
      "phone bookmark",
      "phone",
      "web bookmark",
      "next file",
    ]);
  });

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

describe("isSamePassage", () => {
  const quote = {
    before: "she did ",
    highlight: "not",
    after: " make any reply",
  };

  it("asks a short passage for the text around it", () => {
    expect(isSamePassage(quote, 3)).toBe(false);
    expect(isSamePassage(quote, 10)).toBe(true);
  });

  it("takes a long one by itself, and a short one with little around it", () => {
    const long = {
      ...quote,
      highlight: "a truth universally acknowledged, that",
    };
    expect(isSamePassage(long, 0)).toBe(true);
    expect(
      isSamePassage({ before: "", highlight: "not", after: " so" }, 2),
    ).toBe(true);
  });
});
