import { expect, it } from "vitest";
import {
  catalogueLookupOf,
  filtersOf,
  hasFilters,
  parseAddBookSearch,
  parseLibrarySearch,
} from "./search";

it("keeps the values the Library understands", () => {
  expect(
    parseLibrarySearch({
      q: "dune",
      location: "l1",
      availability: "lent",
      format: "ebook",
      reading: "want",
      genre: "none",
      sort: "author",
      add: true,
      own: "borrowed",
      isbn: "9780441013593",
    }),
  ).toEqual({
    q: "dune",
    location: "l1",
    availability: "lent",
    format: "ebook",
    reading: "want",
    genre: "none",
    sort: "author",
    add: true,
    own: "borrowed",
    isbn: "9780441013593",
  });
});

it("drops values from a hand-edited or outdated address", () => {
  const search = parseLibrarySearch({
    q: "",
    location: 4,
    availability: "stolen",
    format: "audio",
    reading: "skimmed",
    sort: "added",
    add: "true",
    own: "library",
    isbn: null,
  });

  expect(Object.values(search).every((value) => value === undefined)).toBe(
    true,
  );
});

it("keeps the sort by date added only under a series", () => {
  expect(parseLibrarySearch({ sort: "added", series: "s1" })).toMatchObject({
    sort: "added",
    series: "s1",
  });
  expect(parseLibrarySearch({ sort: "added" }).sort).toBeUndefined();
});

it("counts only the filters as filters, not the add dialog's state", () => {
  const search = parseLibrarySearch({ add: true, own: "borrowed", isbn: "1" });

  expect(filtersOf(search)).not.toHaveProperty("add");
  expect(hasFilters(filtersOf(search))).toBe(false);
  expect(hasFilters(filtersOf({ ...search, sort: "title" }))).toBe(true);
});

it("reads the catalogue lookup a library search opens", () => {
  expect(
    parseAddBookSearch({ add: true, title: "der vorleser", lookupIsbn: "" }),
  ).toEqual({ add: true, title: "der vorleser" });
  expect(
    parseAddBookSearch({ add: true, lookupIsbn: "9780140328721", title: 3 }),
  ).toEqual({ add: true, lookupIsbn: "9780140328721" });
});

it("does not count the catalogue lookup as a filter", () => {
  const search = parseLibrarySearch({
    add: true,
    title: "dune",
    lookupIsbn: "9780140328721",
  });

  expect(filtersOf(search)).not.toHaveProperty("title");
  expect(filtersOf(search)).not.toHaveProperty("lookupIsbn");
  expect(hasFilters(filtersOf(search))).toBe(false);
});

it("looks an ISBN up by its ISBN and anything else by title", () => {
  expect(catalogueLookupOf("0-14-032872-6")).toEqual({
    add: true,
    lookupIsbn: "9780140328721",
  });
  expect(catalogueLookupOf(" der vorleser ")).toEqual({
    add: true,
    title: "der vorleser",
  });
  // A number with a wrong check digit is searched as text.
  expect(catalogueLookupOf("9780140328722")).toEqual({
    add: true,
    title: "9780140328722",
  });
});
