import { expect, test } from "vitest";
import type { Room, Shelf, ShelfCopy, SpineBook } from "../../data/shelves.ts";
import { shelfItems, standsForAllInside } from "./shelf-items.ts";

const book: SpineBook = {
  id: "dune",
  title: "Dune",
  authors: ["Frank Herbert"],
  pageCount: 600,
  duration: null,
  ebook: false,
  audiobook: false,
  thumbnailUrl: null,
};
const copies: ShelfCopy[] = [{ copyId: "copy", book, lent: null }];

const shelf = (locationId: string, loose = false): Shelf => ({
  locationId,
  name: locationId,
  path: loose ? [] : [locationId],
  loose,
  hasPlaces: false,
  copies,
});
const room = (locationId: string, shelves: Shelf[]): Room => ({
  locationId,
  name: locationId,
  hasPlaces: shelves.some(({ loose }) => !loose),
  shelves,
});

const living = room("living", [shelf("big"), shelf("living", true)]);
const study = room("study", [shelf("study", true)]);
const attic = room("attic", []);
const nothingElse = { withoutPlace: [], onDevices: [] };

const keysOf = (...args: Parameters<typeof shelfItems>) =>
  shelfItems(...args).map(({ key }) => key);

test("every room is followed by its shelves", () => {
  expect(
    keysOf({ rooms: [living, study], ...nothingElse }, new Set(), []),
  ).toEqual([
    "room living",
    "shelf big",
    "shelf living",
    "room study",
    "shelf study",
  ]);
});

test("an empty room has one empty shelf, to put books into", () => {
  const items = shelfItems({ rooms: [attic], ...nothingElse }, new Set(), []);
  expect(items[1]).toMatchObject({
    type: "shelf",
    shelf: { locationId: "attic", loose: true, copies: [] },
  });
});

test("a folded room keeps its heading only", () => {
  const items = shelfItems(
    { rooms: [living, study], ...nothingElse },
    new Set(["living"]),
    [],
  );
  expect(items.map(({ key }) => key)).toEqual([
    "room living",
    "room study",
    "shelf study",
  ]);
  expect(items[0]).toMatchObject({ open: false });
  expect(items[1]).toMatchObject({ open: true });
});

test("a room with shelves shows an open check of itself", () => {
  const onShelves = room("living", [shelf("big")]);
  const shelves = { rooms: [onShelves], ...nothingElse };
  expect(keysOf(shelves, new Set(), ["big"])).toEqual([
    "room living",
    "shelf big",
  ]);
  const items = shelfItems(shelves, new Set(), ["living"]);
  expect(items.map(({ key }) => key)).toEqual([
    "room living",
    "shelf big",
    "shelf living",
  ]);
  expect(items[2]).toMatchObject({
    shelf: { loose: true, hasPlaces: true, copies: [] },
  });

  const liesAbout = { rooms: [living], ...nothingElse };
  expect(keysOf(liesAbout, new Set(), ["living"])).toEqual(
    keysOf(liesAbout, new Set(), []),
  );
});

test("what has no place and what is only a file comes last, each if there is any", () => {
  expect(
    keysOf(
      { rooms: [study], withoutPlace: copies, onDevices: [book] },
      new Set(["onDevices"]),
      [],
    ),
  ).toEqual([
    "room study",
    "shelf study",
    "room withoutPlace",
    "withoutPlace",
    "room onDevices",
  ]);
  expect(keysOf({ rooms: [], ...nothingElse }, new Set(), [])).toEqual([]);
});

test("a row without a book of its own stands for what a check counts inside it", () => {
  const bookcase = { ...shelf("big"), hasPlaces: true, copies: [] };
  expect(standsForAllInside(bookcase, { inside: true })).toBe(true);
  expect(standsForAllInside(bookcase, { inside: false })).toBe(false);
  expect(standsForAllInside(bookcase, undefined)).toBe(false);
  // Its own number is right about its own books.
  expect(standsForAllInside({ ...bookcase, copies }, { inside: true })).toBe(
    false,
  );
  // Nothing is inside it that the check could count.
  const empty = { ...shelf("study", true), copies: [] };
  expect(standsForAllInside(empty, { inside: true })).toBe(false);
});

test("a field to add a shelf ends each open room, and one for a room the rooms", () => {
  const room = (locationId: string) => ({
    locationId,
    name: locationId,
    hasPlaces: false,
    shelves: [],
  });
  const keys = shelfItems(
    {
      rooms: [room("study"), room("attic"), room("home")],
      withoutPlace: [],
      onDevices: [],
      homeId: "home",
    },
    new Set(["attic"]),
    [],
    true,
  ).map(({ key }) => key);
  expect(keys).toEqual([
    "room study",
    "shelf study",
    "add study",
    "room attic",
    "room home",
    "shelf home",
    "add",
  ]);
});
