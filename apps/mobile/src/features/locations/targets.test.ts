import { describe, expect, it } from "vitest";
import type { LocationNode } from "../../data/locations.ts";
import {
  directChildCount,
  mayGoNowhere,
  placeNamed,
  topEntry,
} from "./targets.ts";

const node = (
  id: string,
  parentId: string | null,
  path: string[],
  bookCount = 0,
): LocationNode => ({
  id,
  parentId,
  name: path[path.length - 1] ?? id,
  path,
  bookCount,
});

const tree: LocationNode[] = [
  node("home", null, ["Home"], 4),
  node("living", "home", ["Home", "Living room"], 3),
  node("shelf", "living", ["Home", "Living room", "Shelf A"], 2),
  node("top", "shelf", ["Home", "Living room", "Shelf A", "Top"], 1),
  node("study", "home", ["Home", "Study"], 1),
  node("attic", null, ["Attic"], 0),
];

describe("directChildCount", () => {
  it("counts only direct children, not grandchildren", () => {
    expect(directChildCount(tree, "home")).toBe(2);
    expect(directChildCount(tree, "living")).toBe(1);
    expect(directChildCount(tree, "top")).toBe(0);
    expect(directChildCount(tree, "attic")).toBe(0);
  });
});

it("a place moves to the top, and with a home into it as a room", () => {
  const place = (id: string, parentId: string | null) => ({ id, parentId });
  const rooms = [place("Living room", null), place("Study", null)];
  expect(topEntry([...rooms, place("Shelf", "Study")], "Shelf")).toEqual({
    to: null,
    own: false,
  });

  const home = [
    place("Home", null),
    place("Living room", "Home"),
    place("Shelf", "Living room"),
  ];
  expect(topEntry(home, "Shelf")).toBeNull();
  expect(topEntry(home, "Living room")).toBeNull();
  expect(topEntry(home, "Home")).toBeNull();
  const roomy = [...home, place("Box", "Shelf"), place("Study", "Home")];
  expect(topEntry(roomy, "Shelf")).toEqual({ to: "Home", own: true });
});

it("no place moves out to be a room if that would end the home", () => {
  const place = (id: string, parentId: string | null) => ({ id, parentId });
  const places = [
    place("Home", null),
    place("Living room", "Home"),
    place("Shelf A", "Living room"),
    place("Study", "Home"),
  ];
  expect(topEntry(places, "Shelf A")).toBeNull();
  expect(topEntry([...places, place("Drawer", "Study")], "Shelf A")).toEqual({
    to: "Home",
    own: true,
  });
});

it("a name that is taken leads to the place that has it", () => {
  const places = [
    { id: "a", parentId: "room", name: "Top Board" },
    { id: "b", parentId: null, name: "Attic" },
  ];
  expect(placeNamed(places, "room", "top board")?.id).toBe("a");
  expect(placeNamed(places, null, "top board")).toBeUndefined();
});

it("a home's room with shelves is not deleted into no place", () => {
  const place = (id: string, parentId: string | null) => ({ id, parentId });
  const home = [
    place("Home", null),
    place("Living room", "Home"),
    place("Shelf", "Living room"),
    place("Study", "Home"),
  ];
  expect(mayGoNowhere(home, "Living room")).toBe(false);
  // Books alone start no second place on top.
  expect(mayGoNowhere(home, "Study")).toBe(true);
  expect(mayGoNowhere(home, "Shelf")).toBe(true);
  const rooms = [place("Room", null), place("A", "Room"), place("B", null)];
  expect(mayGoNowhere(rooms, "A")).toBe(true);
  expect(mayGoNowhere(rooms, "Room")).toBe(true);
});
