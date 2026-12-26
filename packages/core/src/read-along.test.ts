import { describe, expect, it } from "vitest";
import {
  isNearTranscriptEnd,
  linesByChapter,
  spokenLineAt,
} from "./read-along.ts";

const line = (start: number, end: number) => ({
  start,
  end,
  text: `at ${start}`,
});

describe("spokenLineAt", () => {
  const lines = [line(1000, 2000), line(2000, 3500), line(9000, 9500)];

  it.each([
    ["before the first line", 999, -1],
    ["at a line's start", 1000, 0],
    ["where one line ends and the next starts", 2000, 1],
    ["in a pause", 6000, 1],
    ["after the last line", 60_000, 2],
  ])("%s", (_, time, index) => {
    expect(spokenLineAt(lines, time)).toBe(index);
  });

  it("knows no line in an empty transcript", () => {
    expect(spokenLineAt([], 1000)).toBe(-1);
  });

  it("finds each of many lines", () => {
    const many = Array.from({ length: 9000 }, (_, i) =>
      line(i * 3000, i * 3000 + 2900),
    );
    expect(
      many.every(({ start }, i) => spokenLineAt(many, start + 1500) === i),
    ).toBe(true);
  });
});

describe("linesByChapter", () => {
  it("starts a part where a chapter starts", () => {
    const [a, b, c] = [line(500, 900), line(1000, 1900), line(5000, 5900)];
    expect(linesByChapter([a, b, c], [{ start: 0 }, { start: 5000 }])).toEqual([
      { chapter: 0, first: 0, lines: [a, b] },
      { chapter: 1, first: 2, lines: [c] },
    ]);
  });

  it("counts a line to the chapter most of it is in", () => {
    const [a, b] = [line(4000, 5020), line(4976, 5900)];
    expect(linesByChapter([a, b], [{ start: 0 }, { start: 5000 }])).toEqual([
      { chapter: 0, first: 0, lines: [a] },
      { chapter: 1, first: 1, lines: [b] },
    ]);
  });

  it("leaves out a chapter without lines", () => {
    const [a, b] = [line(0, 900), line(9000, 9900)];
    expect(
      linesByChapter([a, b], [{ start: 0 }, { start: 3000 }, { start: 8000 }]),
    ).toEqual([
      { chapter: 0, first: 0, lines: [a] },
      { chapter: 2, first: 1, lines: [b] },
    ]);
  });

  it("is one part without chapters", () => {
    const lines = [line(0, 900), line(9000, 9900)];
    expect(linesByChapter(lines, [])).toEqual([
      { chapter: null, first: 0, lines },
    ]);
  });

  it("puts lines from before the first chapter in it", () => {
    const lines = [line(0, 900), line(2000, 2900)];
    expect(linesByChapter(lines, [{ start: 1000 }])).toEqual([
      { chapter: 0, first: 0, lines },
    ]);
  });

  it("is empty without lines", () => {
    expect(linesByChapter([], [{ start: 0 }])).toEqual([]);
  });
});

describe("isNearTranscriptEnd", () => {
  it("only knows an end where a transcript is unfinished", () => {
    expect(isNearTranscriptEnd(null, 600_000)).toBe(false);
    expect(isNearTranscriptEnd(600_000, 480_000)).toBe(false);
    expect(isNearTranscriptEnd(600_000, 480_001)).toBe(true);
    expect(isNearTranscriptEnd(600_000, 700_000)).toBe(true);
  });
});
