import type { TranscriptLine } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import { type Chunk, isThin, linesOf, wordCount } from "./heard.ts";

const chunk = (
  from: number | null,
  to: number | null,
  text: string,
): Chunk => ({ timestamp: [from, to], text });

const hear = (chunks: Chunk[], { length = 30_000, last = false } = {}) =>
  linesOf(chunks, { start: 60_000, length, last });

const texts = (chunks: Chunk[], length?: number) =>
  hear(chunks, { length }).lines.map((line) => line.text);

const inTurn = (words: string[], times: number): Chunk[] =>
  Array.from({ length: times }, () => words)
    .flat()
    .map((word, index) => chunk(index, index + 1, word));

const unfinished = [chunk(0, 4.5, " Eins."), chunk(4.5, null, " Zwei")];

describe("linesOf", () => {
  it("leaves out what is not finished", () => {
    expect(hear(unfinished)).toEqual({
      lines: [{ start: 60_000, end: 64_500, text: "Eins." }],
      end: 64_500,
    });
  });

  it("keeps the unfinished end of a track", () => {
    expect(hear(unfinished, { last: true })).toEqual({
      lines: [
        { start: 60_000, end: 64_500, text: "Eins." },
        { start: 64_500, end: 90_000, text: "Zwei" },
      ],
      end: 90_000,
    });
  });

  it("goes on after a window without speech", () => {
    expect(hear([])).toEqual({ lines: [], end: 90_000 });
  });

  it.each([1, 27.5])(
    "leaves a sentence that starts %s s late to the next window",
    (from) => {
      expect(hear([chunk(from, null, "Spät")])).toEqual({
        lines: [],
        end: 60_000 + from * 1000,
      });
    },
  );

  it("keeps an unfinished sentence that fills the window", () => {
    expect(hear([chunk(0.999, null, "Lang")])).toEqual({
      lines: [{ start: 60_999, end: 90_000, text: "Lang" }],
      end: 90_000,
    });
  });

  it("keeps a late sentence at the end of a track", () => {
    expect(hear([chunk(27.5, null, "Ende")], { last: true }).lines).toEqual([
      { start: 87_500, end: 90_000, text: "Ende" },
    ]);
  });

  it("always moves on", () => {
    expect(hear([chunk(0, 0.2, "Ja.")]).end).toBe(61_000);
  });

  it("holds the times inside the window", () => {
    expect(hear([chunk(-1, 31.2, "Ja.")]).lines).toEqual([
      { start: 60_000, end: 90_000, text: "Ja." },
    ]);
  });

  it("gives whole milliseconds", () => {
    const window = { start: 0, length: 60_000, last: false };
    expect(linesOf([chunk(16.1, 32.06, "Ja.")], window)).toEqual({
      lines: [{ start: 16_100, end: 32_060, text: "Ja." }],
      end: 32_060,
    });
  });

  it("leaves out lines without a word", () => {
    expect(texts([chunk(0, 1, " ..."), chunk(1, 2, "Ja.")])).toEqual(["Ja."]);
  });

  it.each([
    ["four times one line", inTurn(["Bild"], 4), ["Bild"]],
    ["three times one line", inTurn(["Bild"], 3), ["Bild", "Bild", "Bild"]],
    [
      "two lines in turn, four times",
      inTurn(["Bild", "der Putzkraft"], 4),
      ["Bild", "der Putzkraft"],
    ],
  ])("drops what the model repeats: %s", (_, chunks, kept) => {
    expect(texts(chunks)).toEqual(kept);
  });

  it("drops what the model repeats: the case from the trial", () => {
    const chunks = Array.from({ length: 4 }, () => [
      chunk(58.02, 58.14, "Bild"),
      chunk(58.14, 58.04, "der Putzkraft den"),
    ]).flat();
    expect(
      linesOf(chunks, { start: 0, length: 60_000, last: false }).lines,
    ).toEqual([{ start: 58_020, end: 58_140, text: "Bild" }]);
  });
});

describe("wordCount", () => {
  it("counts the words of all lines", () => {
    expect(
      wordCount([
        { start: 0, end: 1, text: "Ado und Eva." },
        { start: 1, end: 2, text: "Nein!" },
      ]),
    ).toBe(4);
  });
});

describe("isThin", () => {
  const line = (start: number, end: number, text = "Ja."): TranscriptLine => ({
    start,
    end,
    text,
  });
  const thirteen = "a b c d e f g h i j k l m";

  it.each([
    ["30 s for three words", [line(0, 30_000, "Ado und Eva")], 30_000, true],
    ["9 s for one word", [line(0, 9_000, "Nein.")], 9_000, false],
    ["12 s for 13 words", [line(0, 12_000, thirteen)], 12_000, false],
    ["no line in 30 s", [], 30_000, true],
    ["a first line after 8.5 s", [line(8_500, 10_000)], 10_000, true],
    [
      "no longer gap",
      [line(8_000, 9_000), line(17_000, 18_000)],
      26_000,
      false,
    ],
  ])("%s", (_, lines, end, thin) => {
    expect(isThin({ lines, end }, 0)).toBe(thin);
  });
});
