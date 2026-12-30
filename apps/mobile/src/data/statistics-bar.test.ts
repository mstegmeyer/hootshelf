import { expect, test } from "vitest";
import { type Bar, parseBar } from "./statistics-bar.ts";

test("reads back every bar the statistics open", () => {
  const bars: Bar[] = [
    { kind: "finished", year: 2026 },
    { kind: "finished", year: 2026, month: 12 },
    { kind: "genre", year: 2026, genreId: "none", genre: "No genre" },
    { kind: "format", year: 2026, format: "ebook", name: "E-book" },
    { kind: "format", year: 2026, format: "none", name: "Unknown" },
    { kind: "undated" },
    { kind: "pages", year: 2026, month: 1 },
    { kind: "time", year: 2026, month: 12 },
  ];
  for (const bar of bars) {
    expect(parseBar(JSON.stringify(bar))).toEqual(bar);
  }
});

test("takes nothing but what the bar's kind has", () => {
  expect(parseBar('{"kind":"undated","userId":"someone"}')).toEqual({
    kind: "undated",
  });
});

test("answers null for a missing, broken or wrongly shaped bar", () => {
  for (const bar of [
    undefined,
    ["{}", "{}"],
    "",
    "{",
    "null",
    "42",
    "[]",
    "{}",
    '{"kind":"other"}',
    '{"kind":"finished"}',
    '{"kind":"finished","year":"2026"}',
    '{"kind":"finished","year":2026.5}',
    '{"kind":"finished","year":2026,"month":13}',
    '{"kind":"genre","year":2026,"genre":"Crime"}',
    '{"kind":"genre","year":2026,"genreId":1,"genre":"Crime"}',
    '{"kind":"format","year":2026,"format":"scroll","name":"Scroll"}',
    '{"kind":"format","year":2026,"format":"ebook"}',
    '{"kind":"pages","year":2026}',
    '{"kind":"time","year":2026,"month":0}',
  ]) {
    expect(parseBar(bar), String(bar)).toBeNull();
  }
});
