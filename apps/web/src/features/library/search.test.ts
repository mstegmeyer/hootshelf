import { expect, it } from "vitest";
import { filtersOf, hasFilters, parseLibrarySearch } from "./search";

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

it("counts only the filters as filters, not the add dialog's state", () => {
  const search = parseLibrarySearch({ add: true, own: "borrowed", isbn: "1" });

  expect(filtersOf(search)).not.toHaveProperty("add");
  expect(hasFilters(filtersOf(search))).toBe(false);
  expect(hasFilters(filtersOf({ ...search, sort: "title" }))).toBe(true);
});
