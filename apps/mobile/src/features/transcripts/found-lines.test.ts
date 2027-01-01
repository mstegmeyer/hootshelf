import { describe, expect, it } from "vitest";
import { foundLines, passageOf } from "./found-lines.ts";

const lines = [
  "He who controls the spice",
  "controls the universe. The spice",
  "must flow.",
  "Must we? The spice is here.",
  "Ein Café am Rand",
].map((text, i) => ({ start: i * 1000, text }));

describe("foundLines", () => {
  it("finds a phrase, also over two lines", () => {
    expect(foundLines(lines, "the spice must")).toEqual([1]);
    expect(foundLines(lines, "controls the sp")).toEqual([0]);
  });

  it("takes words in any order only without a phrase", () => {
    expect(foundLines(lines, "controls spice")).toEqual([0, 1]);
    expect(foundLines(lines, "the universe")).toEqual([1]);
  });

  it("ignores accents", () => {
    expect(foundLines(lines, "cafe")).toEqual([4]);
  });

  it("gives null below three letters and nothing when nothing fits", () => {
    expect(foundLines(lines, "th")).toBeNull();
    expect(foundLines(lines, "sandworm")).toEqual([]);
  });

  it("searches 20,000 lines in less than 50 ms", () => {
    const many = Array.from({ length: 20_000 }, (_, i) => ({
      start: i,
      text: `Une ligne très ordinaire, numéro ${i} of a long book`,
    }));
    foundLines(many, "ordinaire");
    // The fastest of a few: a busy computer slows down one of them, not all.
    const times = Array.from({ length: 5 }, () => {
      const before = performance.now();
      expect(foundLines(many, "book une absent")).toEqual([]);
      return performance.now() - before;
    });
    expect(Math.min(...times)).toBeLessThan(50);
  });
});

describe("passageOf", () => {
  const marked = (index: number, typed: string) =>
    passageOf(lines, index, typed)
      .map((part) => (part.marked ? `[${part.text}]` : part.text))
      .join("");

  it("marks the words that were asked for", () => {
    expect(marked(4, "cafe ra")).toBe("Ein [Café] am [Rand]");
  });

  it("goes on into the next line when the hit does", () => {
    expect(marked(1, "spice must")).toBe(
      "controls the universe. The [spice] [must] flow.",
    );
  });
});
