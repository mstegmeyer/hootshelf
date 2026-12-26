import { describe, expect, it } from "vitest";
import { applySuggestion, insertWord, typedWord } from "./insert-word";

describe("typedWord", () => {
  it.each([
    ["{author}/{ti", 12, { start: 10, typed: "ti" }],
    ["{title}{ - ", 11, { start: 11, typed: "" }],
    ["{Vol. num", 9, { start: 6, typed: "num" }],
    ["{number - ", 10, null],
    ["{Vol_number - ", 14, { start: 14, typed: "" }],
    ["{author_so", 10, { start: 1, typed: "author_so" }],
    ["{author_", 8, { start: 1, typed: "author_" }],
    ["{_ye", 4, { start: 2, typed: "ye" }],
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
    ["{author_so", [10, 10], "author_sort", "{author_sort}", 13],
    ["{author_sort}", [10, 10], "author_sort", "{author_sort}", 13],
    ["{author_sort}", [7, 7], "author", "{author}", 8],
    ["{series_}", [7, 7], "series", "{series_}", 7],
    ["{title}", [3, 3], "year", "{year}", 6],
  ] as const)("in %s at %j", (before, selection, word, text, cursor) =>
    expect(insertWord(before, [...selection], word)).toEqual({ text, cursor }),
  );
});

describe("applySuggestion", () => {
  it.each([
    [
      "{title}{ - autor}",
      "{ - autor}",
      "autor",
      "{author}",
      "{title}{ - author}",
    ],
    [
      "{Vol. numbr}{title}",
      "{Vol. numbr}",
      "numbr",
      "{number}",
      "{Vol. number}{title}",
    ],
    ["{the titel}", "{the titel}", "titel", "{title}", "{the title}"],
  ])("repairs %s", (pattern, part, typed, suggestion, repaired) =>
    expect(applySuggestion(pattern, { part, typed, suggestion })).toBe(
      repaired,
    ),
  );
});
