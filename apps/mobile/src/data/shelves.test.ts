import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, test } from "vitest";
import { listLibrary } from "./library.ts";
import { applyPull } from "./pull.ts";
import { copy, type LocalDb, location } from "./schema.ts";
import { finishCheck, startCheck } from "./shelf-check.ts";
import {
  copiesAt,
  listShelves,
  type ShelfCopy,
  type Shelves,
  standsAt,
  takenBack,
} from "./shelves.ts";
import {
  buildLibrary,
  type Library,
  largeLibrary,
  localCopy,
  ok,
  pullInto,
} from "./test/fixture.ts";

const today = "2026-11-10";

const titles = (shelf: { copies: ShelfCopy[] } | undefined) =>
  shelf?.copies.map(({ book }) => book.title);

const allCopies = ({ rooms, withoutPlace }: Shelves) => [
  ...rooms.flatMap(({ shelves }) => shelves.flatMap(({ copies }) => copies)),
  ...withoutPlace,
];

describe("the shelves of a household", () => {
  let library: Library;
  let db: LocalDb;
  let lentOn: string | undefined;

  beforeAll(async () => {
    library = await buildLibrary(createTestApp());
    const { api } = library.admin;
    const lent = (await ok(api.loans.lent.$get({ query: {} }))).items;
    const due = (bookId: string, dueOn: string) => {
      const id = lent.find(({ book }) => book.id === bookId)?.id ?? "";
      return ok(api.loans[":id"].$patch({ param: { id }, json: { dueOn } }));
    };
    await due(library.books.dune, "2026-11-10");
    await due(library.books.messiah, "2026-11-09");
    lentOn = lent.find(({ book }) => book.id === library.books.dune)?.copy?.id;
    db = localCopy();
    await pullInto(db, api);
  });

  const read = (...options: [Parameters<typeof listShelves>[3]?]) =>
    listShelves(db, library.admin.id, today, ...options);

  test("stand in their rooms, with what lies about there at the end", () => {
    const { rooms } = read();
    expect(rooms.map((room) => room.name)).toEqual([
      "Living room",
      "Study",
      "Attic",
    ]);
    expect(
      rooms[0]?.shelves.map((shelf) => [shelf.path.join(" › "), shelf.loose]),
    ).toEqual([
      ["Shelf A", false],
      ["Shelf A › Top board", false],
      ["", true],
    ]);
    expect(rooms[0]?.shelves.map(({ hasPlaces }) => hasPlaces)).toEqual([
      true,
      false,
      true,
    ]);
    expect(titles(rooms[0]?.shelves[1])).toContain("Dune");
    expect(titles(rooms[0]?.shelves[2])).toEqual(["A Wizard of Earthsea"]);
    expect(rooms[1]?.shelves.map(({ loose }) => loose)).toEqual([true]);
    expect(rooms.map(({ hasPlaces }) => hasPlaces)).toEqual([
      true,
      false,
      false,
    ]);
  });

  test("keep an empty room, to put books into", () => {
    expect(read().rooms[2]?.shelves).toEqual([]);
  });

  test("keep apart what has no place and what is only a file", () => {
    const { withoutPlace, onDevices } = read();
    expect(titles({ copies: withoutPlace })).toContain("The Hobbit");
    expect(onDevices.map((book) => book.id)).toEqual([library.books.ebook]);
    expect(onDevices[0]).toMatchObject({ ebook: true, audiobook: false });
  });

  test("have every copy in exactly one place, by author and then title", () => {
    const shown = read();
    const ids = allCopies(shown).map(({ copyId }) => copyId);
    const all = db.select({ id: copy.id }).from(copy).all();
    expect(ids.toSorted()).toEqual(all.map(({ id }) => id).toSorted());

    const sorted = listLibrary(db, library.admin.id, {
      sort: "author",
    }).items.map(({ id }) => id);
    for (const { copies } of [
      ...shown.rooms.flatMap(({ shelves }) => shelves),
      { copies: shown.withoutPlace },
    ]) {
      const order = copies.map(({ book }) => sorted.indexOf(book.id));
      expect(order).toEqual(order.toSorted((a, b) => a - b));
    }
  });

  test("have a book with two copies twice, and only the lent one is a gap", () => {
    const dunes = allCopies(read()).filter(
      ({ book }) => book.id === library.books.dune,
    );
    expect(dunes).toHaveLength(2);
    expect(dunes.find(({ copyId }) => copyId === lentOn)?.lent).toEqual({
      to: "Lena",
      late: false,
    });
    expect(dunes.find(({ copyId }) => copyId !== lentOn)?.lent).toBeNull();
  });

  test("say that a book is late from the day after it was due back", () => {
    const messiah = allCopies(read()).find(
      ({ book }) => book.id === library.books.messiah,
    );
    expect(messiah?.lent).toEqual({ to: "Lena", late: true });
  });

  test("leave out what a search does not find, and shelves without a match", () => {
    const { rooms, withoutPlace, onDevices } = read({ q: " herbert " });
    expect(
      rooms.map(({ name, hasPlaces, shelves }) => [
        name,
        hasPlaces,
        shelves.map((shelf) => [shelf.path.join(" › "), titles(shelf)]),
      ]),
    ).toEqual([
      [
        "Living room",
        true,
        [
          ["Shelf A", ["dune messiah"]],
          ["Shelf A › Top board", ["Dune"]],
        ],
      ],
      ["Study", false, [["", ["Dune"]]]],
    ]);
    expect(withoutPlace).toEqual([]);
    expect(onDevices).toEqual([]);
    expect(read({ q: "nobody wrote this" }).rooms).toEqual([]);
    expect(read({ q: "  " })).toEqual(read());
  });

  test("leave out what is about to go", () => {
    const before = allCopies(read()).length;
    const book = read({ going: new Set([library.books.dune]) });
    expect(allCopies(book)).toHaveLength(before - 2);
    const oneCopy = read({ going: new Set([lentOn ?? ""]) });
    expect(allCopies(oneCopy)).toHaveLength(before - 1);

    // Its PDF is what will be left of it.
    const momo = allCopies(read()).find(
      (each) => each.book.id === library.books.momo,
    );
    const { onDevices } = read({ going: new Set([momo?.copyId ?? ""]) });
    expect(onDevices.map(({ id }) => id)).toContain(library.books.momo);
  });
});

test("leave out a place that is about to go", () => {
  const db = localCopy();
  applyPull(db, largeLibrary(6));
  const [first] = listShelves(db, "user-1", today).rooms;
  const going = new Set([first?.locationId ?? ""]);
  const left = listShelves(db, "user-1", today, { going }).rooms;
  expect(left.map(({ locationId }) => locationId)).not.toContain(
    first?.locationId,
  );
});

describe("rooms", () => {
  const withPlaces = (places: [id: string, parentId: string | null][]) => {
    const db = localCopy();
    applyPull(db, largeLibrary(6));
    db.delete(location).run();
    if (places.length > 0) {
      db.insert(location)
        .values(
          places.map(([id, parentId], position) => ({
            id,
            parentId,
            name: id,
            position,
          })),
        )
        .run();
    }
    db.update(copy).set({ locationId: null }).run();
    return db;
  };
  const rooms = (db: LocalDb) =>
    listShelves(db, "user-1", today).rooms.map(({ name }) => name);

  const home: [string, string | null][] = [
    ["Home", null],
    ["Living room", "Home"],
    ["Shelf", "Living room"],
  ];
  const shown = (db: LocalDb) => {
    const { rooms, homeId } = listShelves(db, "user-1", today);
    return {
      homeId,
      rooms: rooms.map(({ name, shelves }) => [
        name,
        shelves.map((shelf) => shelf.name),
      ]),
    };
  };

  test("are none while there are no places", () => {
    expect(shown(withPlaces([]))).toEqual({ homeId: null, rooms: [] });
  });

  test("are the only place on top while nothing in it has places", () => {
    expect(
      shown(
        withPlaces([
          ["Living room", null],
          ["Shelf", "Living room"],
        ]),
      ),
    ).toEqual({ homeId: null, rooms: [["Living room", ["Shelf"]]] });
    expect(
      shown(
        withPlaces([
          ["Home", null],
          ["Living room", "Home"],
          ["Study", "Home"],
        ]),
      ),
    ).toEqual({ homeId: null, rooms: [["Home", ["Living room", "Study"]]] });
  });

  test("are what is in the home, once a place in it has places", () => {
    expect(shown(withPlaces([...home, ["Study", "Home"]]))).toEqual({
      homeId: "Home",
      rooms: [
        ["Living room", ["Shelf"]],
        ["Study", []],
      ],
    });
  });

  test("end with the home itself when a book is only somewhere in it", () => {
    const db = withPlaces(home);
    db.update(copy)
      .set({ locationId: "Home" })
      .where(eq(copy.bookId, "book-1"))
      .run();
    const shown = listShelves(db, "user-1", today).rooms;
    expect(shown.map(({ name }) => name)).toEqual(["Living room", "Home"]);
    expect(shown[1]).toMatchObject({
      hasPlaces: true,
      shelves: [{ loose: true, copies: [{ book: { id: "book-1" } }] }],
    });
  });

  test("keep the home while it is being checked, without a book too", () => {
    const db = withPlaces(home);
    startCheck(db, { locationId: "Living room", inside: true }, 1);
    expect(rooms(db)).toEqual(["Living room"]);
    startCheck(db, { locationId: "Home", inside: true }, 2);
    expect(rooms(db)).toEqual(["Living room", "Home"]);
    expect(listShelves(db, "user-1", today).rooms[1]?.shelves).toEqual([]);
    expect(listShelves(db, "user-1", today, { q: "story" }).rooms).toEqual([]);
    finishCheck(db, "Home");
    expect(rooms(db)).toEqual(["Living room"]);
  });

  test("are the only place itself while nothing is in it", () => {
    expect(rooms(withPlaces([["Home", null]]))).toEqual(["Home"]);
  });
});

test("a copy stands at a place until it is moved or goes", () => {
  const db = localCopy();
  applyPull(db, largeLibrary(6));
  const id = db.select().from(copy).all()[0]?.id ?? "";
  const ofCopy = eq(copy.id, id);
  db.update(copy).set({ locationId: "shelf" }).where(ofCopy).run();
  expect(standsAt(db, id, "shelf")).toBe(true);
  db.update(copy).set({ locationId: "study" }).where(ofCopy).run();
  expect(standsAt(db, id, "shelf")).toBe(false);
  db.delete(copy).where(ofCopy).run();
  expect(standsAt(db, id, "study")).toBe(false);
});

test("a copy stands at no place, and the copies at one are listed", () => {
  const db = localCopy();
  applyPull(db, largeLibrary(6));
  const id = db.select().from(copy).all()[0]?.id ?? "";
  db.update(copy).set({ locationId: null }).run();
  expect(standsAt(db, id, null)).toBe(true);
  db.update(copy).set({ locationId: "x" }).where(eq(copy.id, id)).run();
  expect(standsAt(db, id, null)).toBe(false);
  expect(copiesAt(db, "x")).toEqual([id]);
});

test("a copy without books and places has nothing to show", () => {
  expect(listShelves(localCopy(), "x", today)).toEqual({
    rooms: [],
    withoutPlace: [],
    onDevices: [],
    homeId: null,
  });
});

test("the shelves of a large library take a fixed number of statements", () => {
  const measured = (size: number) => {
    let statements = 0;
    const db = localCopy({ logger: { logQuery: () => statements++ } });
    applyPull(db, largeLibrary(size));
    // A fifth of the books on one shelf.
    db.run(
      `update "copy" set "location_id" = 'location-12' where "id" in (select "id" from "copy" limit ${size / 5})`,
    );
    statements = 0;
    const start = performance.now();
    const shown = listShelves(db, "user-1", today);
    return { statements, shown, ms: performance.now() - start };
  };
  const small = measured(30);
  const large = measured(3000);
  expect(large.statements).toBe(small.statements);
  expect(large.ms).toBeLessThan(250);
  const fullest = Math.max(
    ...large.shown.rooms.flatMap(({ shelves }) =>
      shelves.map(({ copies }) => copies.length),
    ),
  );
  expect(fullest).toBeGreaterThanOrEqual(600);
});

test("a move is taken back for the books whose place is still there", () => {
  const db = localCopy();
  applyPull(db, largeLibrary(6));
  const [one, two, three] = db.select().from(copy).all();
  const ids = [one?.id ?? "", two?.id ?? "", three?.id ?? ""] as const;
  db.delete(location).run();
  db.insert(location)
    .values(
      ["kept", "new"].map((id, position) => ({
        id,
        parentId: null,
        name: id,
        position,
      })),
    )
    .run();
  db.update(copy).set({ locationId: "new" }).run();
  db.update(copy).set({ locationId: "kept" }).where(eq(copy.id, ids[2])).run();
  const moved = [
    { copyId: ids[0], from: "kept", to: "new" },
    { copyId: ids[1], from: "deleted", to: "new" },
    // Put elsewhere in the meantime.
    { copyId: ids[2], from: null, to: "new" },
  ];
  expect(takenBack(db, moved)).toEqual({
    back: [{ copyId: ids[0], from: "new", to: "kept" }],
    gone: true,
  });
});
