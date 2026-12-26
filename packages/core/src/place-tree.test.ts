import { describe, expect, test } from "vitest";
import {
  openAtFirst,
  placeRows,
  placesOutside,
  type TreePlace,
} from "./place-tree.ts";

const place = (id: string, parentId: string | null, name = id): TreePlace => ({
  id,
  parentId,
  name,
});

const places = [
  place("home", null, "Home"),
  place("living", "home", "Living room"),
  place("bookcase", "living", "Big bookcase"),
  place("top", "bookcase", "Top shelf"),
  place("study", "home", "Étude"),
  place("cellar", null, "Cellar"),
  place("box", "cellar", "Box 1"),
];
const shown = (rows: ReturnType<typeof placeRows>) =>
  rows.map((row) => `${"-".repeat(row.depth)}${row.place.name}`);

describe("placeRows", () => {
  test("shows what is inside the open places only", () => {
    expect(shown(placeRows(places, new Set()))).toEqual(["Home", "Cellar"]);
    expect(shown(placeRows(places, new Set(["home", "bookcase"])))).toEqual([
      "Home",
      "-Living room",
      "-Étude",
      "Cellar",
    ]);
  });

  test("says which places can be opened", () => {
    const rows = placeRows(places, new Set(["home"]));
    expect(rows.map((row) => [row.place.id, row.folds, row.open])).toEqual([
      ["home", true, true],
      ["living", true, false],
      ["study", false, false],
      ["cellar", true, false],
    ]);
  });

  test("finds places in closed ones, with the way to them", () => {
    const rows = placeRows(places, new Set(), " SHELF ");
    expect(shown(rows)).toEqual([
      "Home",
      "-Living room",
      "--Big bookcase",
      "---Top shelf",
    ]);
    expect(rows.map((row) => row.onTheWay)).toEqual([true, true, true, false]);
    expect(rows.some((row) => row.folds)).toBe(false);
  });

  test("lists all inside a place found, and ignores accents", () => {
    expect(shown(placeRows(places, new Set(), "living"))).toEqual([
      "Home",
      "-Living room",
      "--Big bookcase",
      "---Top shelf",
    ]);
    expect(shown(placeRows(places, new Set(), "etude"))).toEqual([
      "Home",
      "-Étude",
    ]);
    expect(placeRows(places, new Set(), "attic")).toEqual([]);
  });

  test("keeps a place whose parent is not listed", () => {
    expect(shown(placeRows([place("box", "cellar")], new Set()))).toEqual([
      "box",
    ]);
  });
});

describe("openAtFirst", () => {
  test("opens the way to the chosen place", () => {
    expect(openAtFirst(places, "top")).toEqual(
      new Set(["bookcase", "living", "home"]),
    );
  });

  test("opens nothing without a choice, except a top place that stands alone", () => {
    expect(openAtFirst(places, null)).toEqual(new Set());
    expect(openAtFirst(places.slice(0, 5), null)).toEqual(new Set(["home"]));
    expect(openAtFirst(places, "gone")).toEqual(new Set());
  });
});

describe("placesOutside", () => {
  const outside = (list: TreePlace[], id?: string) =>
    placesOutside(list, id).map((p) => p.id);

  test("leaves out the place and all inside it, in any order of the list", () => {
    expect(outside(places, "living")).toEqual([
      "home",
      "study",
      "cellar",
      "box",
    ]);
    expect(outside([...places].reverse(), "living")).toEqual([
      "box",
      "cellar",
      "study",
      "home",
    ]);
  });

  test("leaves out nothing without a place", () => {
    expect(outside(places)).toEqual(places.map((p) => p.id));
  });
});
