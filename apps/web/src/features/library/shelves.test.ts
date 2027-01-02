import { describe, expect, it } from "vitest";
import type { LocationNode } from "../locations/queries";
import {
  movedCopy,
  type ShelvesAnswer,
  shelfBooks,
  shelvesOf,
  showsPlace,
  withoutHeld,
} from "./shelves";

const place = (
  id: string,
  name: string,
  parent?: LocationNode,
): LocationNode => ({
  id,
  name,
  parentId: parent?.id ?? null,
  path: [...(parent?.path ?? []), name],
  bookCount: 0,
});

const bedroom = place("bed", "Bedroom");
const living = place("liv", "Living room");
const big = place("big", "Big shelf", living);
const study = place("stu", "Study");
const places = [bedroom, living, big, study];

const book = (id: string, title: string) => ({
  id,
  title,
  authors: ["A"],
  pageCount: 400,
  duration: null,
  thumbnailUrl: null,
});
const copy = (id: string, bookId: string, locationId: string | null) => ({
  id,
  bookId,
  locationId,
  lent: null as ShelvesAnswer["copies"][number]["lent"],
});
const file = (id: string, bookId: string, format: "epub" | "audio") => ({
  id,
  bookId,
  format,
  createdAt: 0,
});

const answer: ShelvesAnswer = {
  books: [book("dune", "Dune")],
  copies: [
    copy("c1", "dune", "stu"),
    {
      ...copy("c2", "dune", "bed"),
      lent: { loanId: "l", name: "Lena", dueOn: null },
    },
  ],
  files: [],
};

const summary = (shelves: ReturnType<typeof shelvesOf>) =>
  shelves.map(({ kind, place, count }) => [kind, place?.name, count]);

describe("shelvesOf", () => {
  it("gives each copy its own spine and names the two rooms", () => {
    const shelves = shelvesOf(answer, places, {});
    expect(summary(shelves)).toEqual([
      ["shelf", "Bedroom", 1],
      ["heading", "Living room", 0],
      ["shelf", "Big shelf", 0],
      ["shelf", "Study", 1],
    ]);
    expect(shelves[0]?.spines[0]?.lent?.name).toBe("Lena");
    expect(shelves[3]?.spines[0]?.key).toBe("c1");
  });

  it("puts what lies about in a room last in it, and counts all inside", () => {
    const shelves = shelvesOf(
      {
        ...answer,
        copies: [copy("c1", "dune", "liv"), copy("c2", "dune", "big")],
      },
      places,
      {},
    );
    expect(summary(shelves).slice(1, 4)).toEqual([
      ["heading", "Living room", 2],
      ["shelf", "Big shelf", 1],
      ["loose", "Living room", 1],
    ]);
  });

  it("names no home, whose places are the rooms", () => {
    const home = place("home", "Home");
    const room = place("liv", "Living room", home);
    const shelf = place("big", "Big shelf", room);
    const shelves = shelvesOf(
      { ...answer, copies: [copy("c1", "dune", "home")] },
      [home, room, shelf],
      {},
    );
    expect(shelves.map(({ kind, path }) => [kind, path])).toEqual([
      ["heading", ["Living room"]],
      ["shelf", ["Living room", "Big shelf"]],
      ["loose", []],
    ]);
  });

  it("has a place of its own for what is without one, then the files", () => {
    const shelves = shelvesOf(
      {
        books: [book("dune", "Dune"), book("emma", "Emma")],
        copies: [copy("c1", "dune", null)],
        files: [
          file("f1", "dune", "epub"),
          file("f2", "emma", "audio"),
          file("f3", "emma", "epub"),
        ],
      },
      [],
      {},
    );
    expect(summary(shelves)).toEqual([
      ["unplaced", undefined, 1],
      ["files", undefined, 2],
    ]);
    expect(shelves[1]?.spines.map(({ key, copyId }) => [key, copyId])).toEqual([
      ["emma:audiobook", null],
      ["emma:ebook", null],
    ]);
  });

  it("shows under a filter only what has books", () => {
    expect(summary(shelvesOf(answer, places, { q: "dune" }))).toEqual([
      ["shelf", "Bedroom", 1],
      ["shelf", "Study", 1],
    ]);
  });

  it("leaves out the copies that a place or a format did not ask for", () => {
    expect(summary(shelvesOf(answer, places, { location: "stu" }))).toEqual([
      ["shelf", "Study", 1],
    ]);
    const files = [file("f1", "dune", "epub")];
    expect(
      summary(shelvesOf({ ...answer, files }, places, { format: "ebook" })),
    ).toEqual([["files", undefined, 1]]);
    expect(
      summary(shelvesOf({ ...answer, files }, places, { format: "print" })),
    ).toEqual([
      ["shelf", "Bedroom", 1],
      ["shelf", "Study", 1],
    ]);
  });
});

describe("what is held", () => {
  it("stands on no shelf and counts nowhere", () => {
    const held = withoutHeld(answer, (key) => key === "copy:c1");
    expect(held.copies.map(({ id }) => id)).toEqual(["c2"]);
    expect(withoutHeld(answer, (key) => key === "book:dune").books).toEqual([]);
  });
});

describe("shelfBooks", () => {
  it("says what goes with each book", () => {
    expect(
      shelfBooks({ ...answer, files: [file("f1", "dune", "audio")] }),
    ).toEqual([
      {
        id: "dune",
        title: "Dune",
        copyIds: ["c1", "c2"],
        files: [{ id: "f1", createdAt: 0 }],
        ebook: false,
        audiobook: true,
      },
    ]);
  });
});

describe("movedCopy", () => {
  it("moves that copy and no other", () => {
    expect(
      movedCopy(answer, "c1", "big").copies.map((c) => c.locationId),
    ).toEqual(["big", "bed"]);
  });
});

describe("showsPlace", () => {
  it("knows which places a place filter leaves on the page", () => {
    expect(showsPlace(places, undefined, null)).toBe(true);
    expect(showsPlace(places, "liv", "big")).toBe(true);
    expect(showsPlace(places, "liv", "stu")).toBe(false);
    expect(showsPlace(places, "liv", null)).toBe(false);
    expect(showsPlace(places, "none", null)).toBe(true);
    expect(showsPlace(places, "none", "stu")).toBe(false);
  });
});
