import { facetOf } from "@hootshelf/core";
import { expect, it } from "vitest";
import { emptyAdvice } from "./empty-advice";
import type { Facets } from "./search";

const none = facetOf(0, []);

/** Counts where only the filters named bring books back when they go. */
const bringingBack = (books: Partial<Record<keyof Facets, number>>): Facets => {
  const facet = (key: keyof Facets) => facetOf(books[key] ?? 0, []);
  return {
    location: facet("location"),
    reading: facet("reading"),
    format: facet("format"),
    genre: facet("genre"),
    series: facet("series"),
    narrator: facet("narrator"),
  };
};

it("names the place when it alone brings back six books", () => {
  expect(
    emptyAdvice(
      { location: "study", format: "audiobook" },
      bringingBack({ location: 6 }),
    ),
  ).toEqual({ drop: "location", count: 6 });
});

it("names the filter whose loss brings back the most", () => {
  expect(
    emptyAdvice(
      { location: "study", format: "audiobook", genre: "crime" },
      bringingBack({ location: 2, format: 5, genre: 5 }),
    ),
  ).toEqual({ drop: "format", count: 5 });
});

it("has none for a search alone, nor where no single filter helps", () => {
  const facets = bringingBack({ location: 51, format: 51 });
  expect(emptyAdvice({ q: "dune" }, facets)).toBeNull();
  expect(emptyAdvice({ sort: "title" }, facets)).toBeNull();
  expect(
    emptyAdvice(
      { location: "study", format: "audiobook" },
      { ...facets, location: none, format: none },
    ),
  ).toBeNull();
});
