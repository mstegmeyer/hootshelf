import { resources } from "@hootshelf/locales/web";
import i18next from "i18next";
import { beforeAll, describe, expect, it } from "vitest";
import {
  apiFilters,
  filtersOf,
  findOptionsOf,
  hasFilters,
  isNarrowed,
  parseAddBookSearch,
  parseLibrarySearch,
  showSeriesGaps,
  sortParam,
  summaryText,
} from "./search";

it("keeps the values the Library understands", () => {
  expect(
    parseLibrarySearch({
      q: "dune",
      location: "l1",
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

it("counts only the filters as filters, not what Find or add is asked for", () => {
  const search = parseLibrarySearch({
    add: true,
    own: "borrowed",
    start: true,
    isbn: "1",
  });

  expect(filtersOf(search)).not.toHaveProperty("add");
  expect(filtersOf(search)).not.toHaveProperty("start");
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

it("turns the words of an address into what Find or add is asked for", () => {
  expect(findOptionsOf({ add: true })).toEqual({ wish: false });
  expect(findOptionsOf({ own: "borrowed" })).toBeNull();
  expect(
    findOptionsOf({ add: true, own: "borrowed", start: true }),
  ).toMatchObject({ own: "borrowed", start: true, wish: false });
  expect(findOptionsOf({ add: true, own: "reading-list" })).toMatchObject({
    wish: true,
    own: undefined,
  });
  expect(findOptionsOf({ add: true, lookupIsbn: "9780140328721" })?.text).toBe(
    "9780140328721",
  );
  expect(findOptionsOf({ add: true, title: "Dune" })?.text).toBe("Dune");
  expect(findOptionsOf({ add: true, byHand: "" })?.byHand).toEqual({});
  expect(findOptionsOf({ add: true, isbn: "123" })?.byHand).toEqual({
    isbn: "123",
  });
});

describe("sortParam", () => {
  it("omits the default sort and keeps explicit sorts", () => {
    expect(sortParam("added", {})).toBeUndefined();
    expect(sortParam("title", {})).toBe("title");
    expect(sortParam("author", {})).toBe("author");
    expect(sortParam("series", {})).toBeUndefined();
  });

  it("omits series order under a series and sends added explicitly", () => {
    const inSeries = { series: "s1" };
    expect(sortParam("series", inSeries)).toBeUndefined();
    expect(sortParam("added", inSeries)).toBe("added");
    expect(sortParam("title", inSeries)).toBe("title");
    expect(sortParam("author", inSeries)).toBe("author");
  });
});

describe("showSeriesGaps", () => {
  it("shows gaps only for an unfiltered, complete series list", () => {
    expect(showSeriesGaps({ series: "s1" }, false)).toBe(true);
    expect(showSeriesGaps({}, false)).toBe(false);
    expect(showSeriesGaps({ series: "s1" }, true)).toBe(false);
  });

  it("hides gaps whenever any other filter or sort is active", () => {
    expect(showSeriesGaps({ series: "s1", sort: "title" }, false)).toBe(false);
    expect(showSeriesGaps({ series: "s1", q: "dune" }, false)).toBe(false);
    expect(showSeriesGaps({ series: "s1", location: "l1" }, false)).toBe(false);
    expect(showSeriesGaps({ series: "s1", format: "ebook" }, false)).toBe(
      false,
    );
    expect(showSeriesGaps({ series: "s1", reading: "read" }, false)).toBe(
      false,
    );
    expect(showSeriesGaps({ series: "s1", genre: "g1" }, false)).toBe(false);
  });
});

describe("summaryText", () => {
  const i18n = i18next.createInstance();
  beforeAll(async () => {
    await i18n.init({
      lng: "en",
      resources,
      defaultNS: "library",
    });
  });
  const t = () => i18n.getFixedT("en", "library");

  it("counts the books", () => {
    expect(summaryText(t(), 0)).toBe("0 books");
    expect(summaryText(t(), 1)).toBe("1 book");
  });

  it("counts the shown books of the whole while narrowed", () => {
    expect(summaryText(t(), 31, 1)).toBe("1 of 31 books");
    expect(summaryText(t(), 1, 0)).toBe("0 of 1 book");
  });
});

describe("isNarrowed", () => {
  it("is true for a search or a filter", () => {
    expect(isNarrowed({ q: "dune" })).toBe(true);
    expect(isNarrowed({ format: "ebook" })).toBe(true);
    expect(isNarrowed({ series: "s1", sort: "added" })).toBe(true);
  });

  it("is false without one, whatever the sort", () => {
    expect(isNarrowed({})).toBe(false);
    expect(isNarrowed({ sort: "title" })).toBe(false);
  });
});

describe("apiFilters", () => {
  it("names the location as the server does", () => {
    const params = apiFilters({ location: "shelf-1", genre: "none" });
    expect(params).toEqual({ locationId: "shelf-1", genre: "none" });
    expect(params).not.toHaveProperty("location");
  });
});

describe("view", () => {
  it("can be asked for by a link, and is no filter", () => {
    const search = parseLibrarySearch({ view: "shelves" });
    expect(search.view).toBe("shelves");
    expect(hasFilters(filtersOf(search))).toBe(false);
    expect(parseLibrarySearch({ view: "grid" }).view).toBeUndefined();
  });
});
