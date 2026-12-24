import { describe, expect, it, vi } from "vitest";
import {
  highlightColours,
  highlightTints,
  marksMarkdown,
  planHighlight,
  planSelection,
} from "./highlights.ts";

const text =
  "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.";

const at = (passage: string) => {
  const start = text.indexOf(passage);
  return { start, end: start + passage.length };
};

const highlight = (
  id: string,
  passage: string,
  more: { note?: string; colour?: "yellow" | "green" } = {},
) => ({
  id,
  colour: more.colour ?? ("yellow" as const),
  note: more.note ?? null,
  locator: JSON.stringify({
    href: "one.xhtml",
    type: "application/xhtml+xml",
    locations: { progression: 0 },
    text: { before: "", highlight: passage, after: "" },
  }),
});

const plan = (
  passage: string,
  highlights: ReturnType<typeof highlight>[] = [],
) => planHighlight(text, at(passage), highlights, "blue");

describe("planHighlight", () => {
  it("keeps the selection with the text around it, without its outer space", () => {
    expect(plan(" universally ")).toMatchObject({
      kind: "add",
      colour: "blue",
      note: null,
      replaced: [],
      quote: { highlight: "universally" },
    });
  });

  it("has nothing to keep for white space", () => {
    expect(plan(" ")).toBeNull();
  });

  it("leaves a highlight alone that already covers the selection", () => {
    const stored = highlight("a", "a truth universally");
    expect(plan("truth", [stored])).toEqual({ kind: "same", mark: stored });
  });

  it("extends a highlight it overlaps, keeping colour and note", () => {
    const stored = highlight("a", "a truth universally", {
      note: "Irony",
      colour: "green",
    });
    expect(plan("universally acknowledged", [stored])).toMatchObject({
      kind: "add",
      colour: "green",
      note: "Irony",
      replaced: [stored],
      quote: { highlight: "a truth universally acknowledged" },
    });
  });

  it("makes one of two it overlaps, with both notes in book order", () => {
    const later = highlight("b", "single man", { note: "Who?" });
    const first = highlight("a", "a truth", {
      note: "Irony",
      colour: "green",
    });
    expect(
      plan("truth universally acknowledged, that a single", [later, first]),
    ).toMatchObject({
      colour: "green",
      note: "Irony\n\nWho?",
      replaced: [first, later],
      quote: {
        highlight: "a truth universally acknowledged, that a single man",
      },
    });
  });

  it("goes through the chapter's text once, however many highlights it has", () => {
    const stored = Array.from({ length: 10 }, (_, i) => highlight(`${i}`, "a"));
    const lower = vi.spyOn(String.prototype, "toLowerCase");
    plan("truth", stored);
    expect(lower.mock.calls.length).toBeLessThan(2 * text.length);
    lower.mockRestore();
  });

  it("does not join a highlight that only touches", () => {
    const stored = highlight("a", "It is ");
    expect(plan("a truth", [stored])).toMatchObject({ replaced: [] });
  });
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [
    number,
    number,
  ];
  return (high + 0.05) / (low + 0.05);
};

describe("highlightTints", () => {
  const readers = {
    light: { page: "#fbfbf9", ink: "#1b1e1c" },
    sepia: { page: "#f4ecd8", ink: "#5f4b32" },
    dark: { page: "#1b1e1c", ink: "#e8e9e4" },
  } as const;

  it("stand out from the paper and leave the text readable", () => {
    for (const theme of ["light", "sepia", "dark"] as const) {
      for (const colour of highlightColours) {
        const tint = highlightTints[theme][colour];
        const { page, ink } = readers[theme];
        expect(contrast(tint, page), `${theme} ${colour}`).toBeGreaterThan(1.3);
        expect(contrast(tint, ink), `${theme} ${colour}`).toBeGreaterThan(4.5);
      }
    }
  });
});

const epubMark = (
  kind: "bookmark" | "highlight",
  passage: string,
  more: {
    title?: string;
    total?: number;
    note?: string;
    colour?: "yellow" | "pink";
    found?: boolean;
  } = {},
) => ({
  kind,
  format: "epub",
  time: null,
  found: more.found ?? true,
  note: more.note ?? null,
  colour: kind === "highlight" ? (more.colour ?? ("yellow" as const)) : null,
  locator: JSON.stringify({
    href: "one.xhtml",
    type: "application/xhtml+xml",
    title: more.title,
    locations: { progression: 0, totalProgression: more.total ?? 0 },
    text: { before: "", highlight: passage, after: "" },
  }),
});

const labels = {
  earlier: "From an earlier file",
  page: (page: number) => `Page ${page}`,
  colours: { yellow: "Yellow", green: "Green", blue: "Blue", pink: "Pink" },
};

const book = { title: "Pride and Prejudice", authors: ["Jane Austen"] };

describe("planSelection", () => {
  const select = (
    chapter: string,
    notes: string[] = [],
    end = chapter.length,
  ) =>
    planSelection(
      notes.map((note, i) => ({
        ...highlight(`${i}`, i === 0 ? "first" : "last", { note }),
        kind: "highlight",
        found: true,
      })),
      { href: "one.xhtml", text: chapter, start: 0, end },
      "blue",
      { chapter: undefined, totalProgression: 0 },
    );

  it("refuses a passage too long to be stored", () => {
    expect(select("a ".repeat(33_000))).toEqual({
      kind: "tooLong",
      what: "passage",
    });
  });

  it("refuses to join notes that are too long together", () => {
    const note = "x".repeat(1_500);
    expect(select("first and last", [note, note])).toEqual({
      kind: "tooLong",
      what: "notes",
    });
    expect(select("first and last", [note, "y"])).toMatchObject({
      kind: "add",
    });
  });
});

describe("marksMarkdown", () => {
  it("lists highlights and noted bookmarks in book order, earlier ones last", () => {
    const markdown = marksMarkdown({
      ...book,
      pageCount: 469,
      labels,
      marks: [
        epubMark("highlight", "She is tolerable.", {
          title: "Chapter III",
          colour: "pink",
          note: "Ouch.",
          found: false,
        }),
        epubMark("bookmark", "Without a note", { total: 0.5 }),
        epubMark("bookmark", "My dear\n Mr. Bennet", {
          title: "Chapter I",
          total: 0.02,
          note: "Here.",
        }),
        epubMark("highlight", "It is a truth", {
          title: "Chapter I",
          total: 0.01,
        }),
      ],
    });
    expect(markdown).toBe(`# Pride and Prejudice
Jane Austen

## Chapter I

> It is a truth

Page 5 · Yellow

> My dear Mr. Bennet

Here.

Page 10

## From an earlier file

> She is tolerable.

Ouch.

Chapter III · Pink
`);
  });

  it("is null when there is nothing to export", () => {
    expect(
      marksMarkdown({
        ...book,
        pageCount: null,
        labels,
        marks: [epubMark("bookmark", "Without a note")],
      }),
    ).toBeNull();
  });

  it("names a PDF's page and an audiobook's time", () => {
    const markdown = marksMarkdown({
      ...book,
      pageCount: null,
      labels,
      marks: [
        {
          kind: "bookmark",
          format: "audio",
          time: 75_000,
          found: true,
          note: "Listen again.",
          colour: null,
          locator: JSON.stringify({ title: "Chapter II", time: 15_000 }),
        },
        {
          kind: "bookmark",
          format: "pdf",
          time: null,
          found: true,
          note: "Chart.",
          colour: null,
          locator: "11",
        },
      ],
    });
    expect(markdown).toBe(`# Pride and Prejudice
Jane Austen

## Chapter II

Listen again.

0:00:15

Chart.

Page 12
`);
  });
});

describe("planSelection's limits", () => {
  const selection = { href: "one.xhtml", text, ...at("universally") };
  const page = { chapter: "Chapter I", totalProgression: 0.5 };
  const stored = (id: string, passage: string, more = {}) => ({
    ...highlight(id, passage),
    kind: "highlight",
    found: true,
    ...more,
  });

  it("keeps where the passage starts in its chapter and in the book", () => {
    const plan = planSelection([], selection, "blue", page);
    expect(plan?.kind === "add" && JSON.parse(plan.locator)).toEqual({
      href: "one.xhtml",
      type: "application/xhtml+xml",
      title: "Chapter I",
      locations: {
        progression: selection.start / text.length,
        totalProgression: 0.5,
      },
      text: expect.objectContaining({ highlight: "universally" }),
    });
  });

  it("joins only highlights of this chapter that are still found", () => {
    const covering = stored("a", "universally acknowledged");
    expect(planSelection([covering], selection, "blue", page)?.kind).toBe(
      "same",
    );
    for (const other of [
      { ...covering, found: false },
      { ...covering, kind: "bookmark" },
      { ...covering, locator: covering.locator.replace("one", "two") },
    ]) {
      expect(planSelection([other], selection, "blue", page)).toMatchObject({
        kind: "add",
        replaced: [],
      });
    }
  });

  it("starts no later than what it takes the place of", () => {
    const earlier = stored("a", "truth universally", {
      locator: highlight("a", "truth universally").locator.replace(
        '"progression":0',
        '"progression":0,"totalProgression":0.4',
      ),
    });
    const plan = planSelection(
      [earlier],
      { ...selection, ...at("universally acknowledged") },
      "blue",
      page,
    );
    expect(
      plan?.kind === "add" &&
        JSON.parse(plan.locator).locations.totalProgression,
    ).toBe(0.4);
  });
});
