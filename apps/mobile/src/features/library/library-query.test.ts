import { beforeEach, expect, test, vi } from "vitest";

// The session module reads the keychain, so the test takes the reset
// listeners it registers and calls them itself.
const resets = vi.hoisted(() => [] as (() => void)[]);
vi.mock("../session/session.ts", () => ({
  onSessionReset: (listener: () => void) => {
    resets.push(listener);
  },
}));

const {
  changeLibraryQuery,
  chooseSort,
  clearFilters,
  currentSort,
  filterCount,
  getLibraryQuery,
  showPlaceInLibrary,
  sortChoices,
  subscribeLibraryQuery,
} = await import("./library-query.ts");

beforeEach(() => {
  changeLibraryQuery({ q: "harry", genre: "fantasy", sort: "title" });
});

test("a session reset empties the search, filters and sort", () => {
  expect(getLibraryQuery()).toMatchObject({ q: "harry", genre: "fantasy" });
  for (const reset of resets) reset();
  expect(getLibraryQuery()).toEqual({});
});

test("a session reset tells the listeners", () => {
  let heard = 0;
  const unsubscribe = subscribeLibraryQuery(() => heard++);
  for (const reset of resets) reset();
  unsubscribe();
  expect(heard).toBe(1);
});

test("showing a place drops the search, filters and sort", () => {
  showPlaceInLibrary("shelf");
  expect(getLibraryQuery()).toEqual({ locationId: "shelf" });
});

test("clearing all filters keeps the search and the sort", () => {
  changeLibraryQuery({ series: "discworld", locationId: "shelf" });
  expect(filterCount(getLibraryQuery())).toBe(3);
  clearFilters();
  expect(filterCount(getLibraryQuery())).toBe(0);
  expect(getLibraryQuery()).toMatchObject({ q: "harry", sort: "title" });
});

test("only a series offers its order, which is then the default", () => {
  chooseSort("added");
  expect(getLibraryQuery().sort).toBeUndefined();
  expect(sortChoices(getLibraryQuery())).not.toContain("series");

  changeLibraryQuery({ series: "discworld" });
  expect(sortChoices(getLibraryQuery())[0]).toBe("series");
  expect(currentSort(getLibraryQuery())).toBe("series");
  chooseSort("added");
  expect(getLibraryQuery().sort).toBe("added");
  chooseSort("series");
  expect(getLibraryQuery().sort).toBeUndefined();
});
