import { describe, expect, it } from "vitest";
import { homeOf, mayGoNowhere, topEntry } from "./home.ts";

const place = (id: string, parentId: string | null = null) => ({
  id,
  parentId,
});

describe("homeOf", () => {
  it("is the only place on top once a place in it has places", () => {
    const places = [
      place("home"),
      place("living", "home"),
      place("shelf", "living"),
    ];
    expect(homeOf(places)?.id).toBe("home");
  });

  it("is none while the only place on top is a room with its shelves", () => {
    expect(homeOf([place("living"), place("shelf", "living")])).toBeUndefined();
  });

  it("is none with two places on top, or with none", () => {
    const places = [
      place("living"),
      place("shelf", "living"),
      place("board", "shelf"),
      place("study"),
    ];
    expect(homeOf(places)).toBeUndefined();
    expect(homeOf([])).toBeUndefined();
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
