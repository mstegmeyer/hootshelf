import { expect, test } from "vitest";
import { byHandFrom } from "./from-candidate.ts";

test("typing by hand starts with all that was said of the book", () => {
  const said = {
    title: "Momo",
    subtitle: "Ein Märchenroman",
    authors: ["Michael Ende"],
    description: "Time thieves",
    pageCount: 304,
    publishedYear: 1973,
    language: "de",
    genreId: "g",
    isbn13: "9783522202558",
    coverUrl: "https://covers.example/momo.jpg",
    sources: ["epub" as const],
    series: { name: "Ende", position: 2 },
  };
  const { isbn13, series, ...kept } = said;
  expect(byHandFrom(said)).toEqual({
    ...kept,
    isbns: [isbn13],
    seriesName: "Ende",
    seriesPosition: 2,
  });
  expect(byHandFrom(null)).toEqual({});
});
