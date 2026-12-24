import { describe, expect, it } from "vitest";
import {
  excerpt,
  findQuote,
  pageQuote,
  parseAudioPlace,
  parseEpubPlace,
  quoteAt,
  quoteOnPage,
  sameRecording,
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

describe("sameRecording", () => {
  it("allows two seconds", () => {
    expect(sameRecording(60_000, 62_000)).toBe(true);
    expect(sameRecording(60_000, 57_999)).toBe(false);
    expect(sameRecording(null, 60_000)).toBe(false);
  });
});
