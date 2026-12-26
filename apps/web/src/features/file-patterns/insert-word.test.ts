import { describe, expect, it } from "vitest";
import { applySuggestion, insertWord, typedWord } from "./insert-word";

describe("typedWord", () => {
  it.each([
    ["{author}/{ti", 12, { start: 10, typed: "ti" }],
    ["{title}{ - ", 11, { start: 11, typed: "" }],
    ["{Vol. num", 9, { start: 6, typed: "num" }],
    ["{number - ", 10, null],
    ["{author}/", 9, null],
  ])("in %s at %i", (text, cursor, expected) =>
    expect(typedWord(text, cursor)).toEqual(expected),
  );
});

describe("insertWord", () => {
  it.each([
    ["{author}/{ti", [12, 12], "title", "{author}/{title}", 16],
    ["{author}/{ti}", [12, 12], "title", "{author}/{title}", 16],
    ["{title}{ - ", [11, 11], "year", "{title}{ - year}", 16],
    ["ab", [1, 1], "year", "a{year}b", 7],
    ["{title} old", [8, 11], "year", "{title} {year}", 14],
    ["{ - }", [1, 1], "year", "{year - }", 5],
    ["{title}", [3, 3], "year", "{year}", 6],
  ] as const)("in %s at %j", (before, selection, word, text, cursor) =>
    expect(insertWord(before, [...selection], word)).toEqual({ text, cursor }),
  );
});

describe("applySuggestion", () => {
  it("replaces the mistyped word and keeps the text beside it", () =>
    expect(applySuggestion("{title}{ - autor}", "{ - autor}", "{author}")).toBe(
      "{title}{ - author}",
    ));

  it("replaces the braces when they hold more than one word", () =>
    expect(applySuggestion("{the titel}", "{the titel}", "{title}")).toBe(
      "{title}",
    ));
});
