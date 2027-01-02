import { beforeEach, expect, test, vi } from "vitest";

// The session module reads the keychain, so the test takes the reset
// listeners it registers and calls them itself.
const resets = vi.hoisted(() => [] as (() => void)[]);
vi.mock("../session/session.ts", () => ({
  onSessionReset: (listener: () => void) => {
    resets.push(listener);
  },
}));

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-sqlite/kv-store", () => ({
  default: {
    getItemSync: (key: string) => stored.get(key) ?? null,
    setItemSync: (key: string, value: string) => stored.set(key, value),
    removeItemSync: (key: string) => stored.delete(key),
  },
}));

const {
  changeLibraryQuery,
  chooseSort,
  clearFilters,
  currentSort,
  filterCount,
  forgetGenre,
  getLibraryQuery,
  isQuickChip,
  showGenreInLibrary,
  setLibraryText,
  showNarratorInLibrary,
  showSeriesInLibrary,
  sortChoices,
  subscribeLibraryQuery,
  toggleFilter,
} = await import("./library-query.ts");
const { libraryView, setLibraryView } = await import("./library-view.ts");

beforeEach(() => {
  for (const reset of resets) reset();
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

test("showing a genre drops the search, filters and sort", () => {
  changeLibraryQuery({ availability: "lent" });
  showGenreInLibrary("fantasy");
  expect(getLibraryQuery()).toEqual({ genre: "fantasy" });
});

test("what shows only some books shows their covers, which the filters are for", () => {
  for (const show of [
    showSeriesInLibrary,
    showGenreInLibrary,
    showNarratorInLibrary,
  ]) {
    setLibraryView("shelves");
    show("id");
    expect(libraryView()).toBe("covers");
    // For the next start the person's own choice counts.
    expect([...stored.values()]).toEqual(["shelves"]);
  }
});

test("a chip sets its filter and takes it back", () => {
  clearFilters();
  toggleFilter("availability", "lent");
  expect(getLibraryQuery().availability).toBe("lent");
  expect(filterCount(getLibraryQuery())).toBe(1);
  toggleFilter("availability", "lent");
  expect(getLibraryQuery().availability).toBeUndefined();
});

test("of one kind only one chip is on", () => {
  toggleFilter("format", "print");
  toggleFilter("format", "ebook");
  expect(getLibraryQuery().format).toBe("ebook");
});

test("knows the filters that have a chip of their own at all times", () => {
  expect(isQuickChip("reading", "none")).toBe(true);
  expect(isQuickChip("reading", "want")).toBe(false);
  expect(isQuickChip("genre", "none")).toBe(false);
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

test("a deleted genre takes the filter for it along", () => {
  changeLibraryQuery({ genre: "g1", format: "ebook" });
  forgetGenre("g2");
  expect(getLibraryQuery().genre).toBe("g1");
  forgetGenre("g1");
  expect(getLibraryQuery().genre).toBeUndefined();
  expect(getLibraryQuery().format).toBe("ebook");
});

test("Find's words replace the filters, which can then be added to", () => {
  setLibraryView("shelves");
  setLibraryText("dun");
  toggleFilter("format", "print");
  expect(getLibraryQuery()).toEqual({ q: "dun", format: "print" });
  expect(libraryView()).toBe("covers");
  setLibraryText(null);
  expect(getLibraryQuery()).toEqual({ format: "print" });
});
