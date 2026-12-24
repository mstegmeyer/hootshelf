import { describe, expect, test } from "vitest";
import {
  type CheckInput,
  compareShelf,
  type ShelfBook,
  type ShelfCopy,
  takeBack,
} from "./shelf-check-rules.ts";

const copy = (
  id: string,
  locationId: string | null,
  more: Partial<ShelfCopy> = {},
): ShelfCopy => ({ id, locationId, lent: false, ...more });

/** A book whose ISBN is its id. */
const book = (
  id: string,
  copies: ShelfCopy[],
  more: Partial<ShelfBook> = {},
): ShelfBook => ({ id, isbns: [id], copies, borrowed: false, ...more });

const nothing: CheckInput = { scans: [], ticked: [], same: {}, moved: {} };

/** Checks the room, or the room with its shelf. */
const compare = (
  books: ShelfBook[],
  check: Partial<CheckInput> = {},
  { inside = false, toAdd = [] as string[] } = {},
) => {
  const result = compareShelf({
    scope: inside ? ["room", "shelf"] : ["room"],
    check: { ...nothing, ...check },
    books,
    toAdd,
  });
  const keys = (group: string) =>
    result.rows.filter((row) => row.group === group).map((row) => row.key);
  return {
    ...result,
    kind: result.answer?.kind,
    missing: keys("missing"),
    elsewhere: keys("elsewhere"),
    unknown: keys("unknown"),
    lent: keys("lent"),
    here: keys("here"),
  };
};

describe("what belongs here", () => {
  const books = [
    book("dune", [copy("d", "room")]),
    book("momo", [copy("m", "shelf")]),
    book("emma", [copy("e", "study")]),
  ];

  test("is what stands in the place, without the places inside", () => {
    const result = compare(books, { scans: ["momo"] });
    expect(result).toMatchObject({
      missing: ["d"],
      elsewhere: ["m"],
      here: [],
      found: 0,
      total: 1,
      open: 2,
      kind: "elsewhere",
    });
  });

  test("and in the places inside when they are included", () => {
    const result = compare(books, { scans: ["momo"] }, { inside: true });
    expect(result).toMatchObject({
      missing: ["d"],
      elsewhere: [],
      here: ["m"],
      found: 1,
      total: 2,
      open: 1,
      kind: "here",
    });
  });

  test("in an empty place is nothing, and every book belongs elsewhere", () => {
    const result = compare([book("emma", [copy("e", "study")])], {
      scans: ["emma"],
    });
    expect(result).toMatchObject({ total: 0, found: 0, elsewhere: ["e"] });
  });
});

describe("a scan", () => {
  test("of the same barcode again says so and counts once", () => {
    const books = [book("dune", [copy("d", "room")])];
    const result = compare(books, { scans: ["dune", "dune"] });
    expect(result).toMatchObject({ here: ["d"], found: 1, kind: "again" });
  });

  test("of a second copy finds it", () => {
    const books = [book("dune", [copy("d1", "room"), copy("d2", "room")])];
    const once = compare(books, { scans: ["dune"] });
    expect(once).toMatchObject({ here: ["d1"], missing: ["d2"], kind: "here" });
    const twice = compare(books, { scans: ["dune", "dune"] });
    expect(twice).toMatchObject({
      here: ["d1", "d2"],
      found: 2,
      kind: "another",
      answer: { number: 2, count: 2 },
    });
    const thrice = compare(books, { scans: ["dune", "dune", "dune"] });
    expect(thrice).toMatchObject({ found: 2, kind: "again" });
  });

  test("again does not stand for a copy recorded elsewhere", () => {
    const books = [book("dune", [copy("d1", "room"), copy("d2", "study")])];
    const result = compare(books, { scans: ["dune", "dune"] });
    expect(result).toMatchObject({ elsewhere: [], kind: "again" });
  });

  test("of another ISBN of the book finds a further copy anywhere", () => {
    const isbns = ["hardcover", "paperback"];
    const one = [book("dune", [copy("d", "room")], { isbns })];
    expect(compare(one, { scans: isbns })).toMatchObject({
      here: ["d"],
      found: 1,
      kind: "again",
    });
    const two = [
      book("dune", [copy("d1", "room"), copy("d2", "study")], { isbns }),
    ];
    expect(compare(two, { scans: isbns })).toMatchObject({
      here: ["d1"],
      elsewhere: ["d2"],
      kind: "elsewhere",
    });
    // Each barcode keeps the answer of its own copy.
    expect(compare(two, { scans: [...isbns, "hardcover"] }).kind).toBe("again");
  });

  test("of a book that belongs elsewhere gives the same answer again", () => {
    const books = [book("emma", [copy("e", "study")])];
    const result = compare(books, { scans: ["emma", "emma"] });
    expect(result).toMatchObject({ elsewhere: ["e"], kind: "elsewhere" });
  });

  test("prefers a copy that is here over one elsewhere, and one not lent", () => {
    const books = [
      book("dune", [
        copy("d1", "study"),
        copy("d2", "room", { lent: true }),
        copy("d3", "room"),
      ]),
    ];
    const once = compare(books, { scans: ["dune"] });
    expect(once).toMatchObject({ here: ["d3"], lent: ["d2"], elsewhere: [] });
    const twice = compare(books, { scans: ["dune", "dune"] });
    expect(twice).toMatchObject({ lent: ["d2"], kind: "again" });
  });

  test("stands for one of several copies elsewhere: no place, not lent, oldest", () => {
    const old = copy("old", "study");
    const young = copy("young", "study");
    const lent = copy("lent", "study", { lent: true });
    const placeless = copy("placeless", null);
    const found = (copies: ShelfCopy[]) =>
      compare([book("dune", copies)], { scans: ["dune"] }).elsewhere;
    expect(found([old, lent, placeless])).toEqual(["placeless"]);
    expect(found([lent, old, young])).toEqual(["old"]);
  });
});

describe("a book without a copy", () => {
  test("is not in the library, known or not, until it is on the To add list", () => {
    const books = [book("eyre", [])];
    const scans = ["eyre", "9783257229530"];
    expect(compare(books, { scans })).toMatchObject({
      unknown: ["eyre", "9783257229530"],
      open: 2,
      kind: "unknown",
    });
    const kept = compare(books, { scans }, { toAdd: ["9783257229530"] });
    expect(kept).toMatchObject({
      unknown: ["eyre", "9783257229530"],
      open: 1,
    });
  });

  test("that is borrowed is here, and changes no number", () => {
    const books = [book("eyre", [], { borrowed: true })];
    expect(compare(books, { scans: ["eyre"] })).toMatchObject({
      here: ["eyre"],
      unknown: [],
      found: 0,
      total: 0,
      kind: "here",
    });
    expect(compare(books, { scans: ["eyre", "eyre"] }).kind).toBe("again");
  });
});

describe("a lent copy", () => {
  const books = [book("hobbit", [copy("h", "room", { lent: true })])];

  test("is no difference and is not counted", () => {
    const result = compare(books);
    expect(result).toMatchObject({ lent: ["h"], total: 0, open: 0 });
  });

  test("found all the same is here, and still not counted", () => {
    const result = compare(books, { scans: ["hobbit"] });
    expect(result).toMatchObject({
      lent: [],
      here: ["h"],
      found: 0,
      total: 0,
      kind: "here",
    });
  });
});

describe("a tick", () => {
  test("finds a book without a barcode", () => {
    const books = [book("old", [copy("o", "room")], { isbns: [] })];
    expect(compare(books, { ticked: ["o"] })).toMatchObject({
      here: ["o"],
      found: 1,
      open: 0,
    });
  });

  test("and a scan of the same copy count once", () => {
    const books = [book("dune", [copy("d1", "room"), copy("d2", "room")])];
    const check = { ticked: ["d2"], scans: ["dune"] };
    expect(compare(books, check)).toMatchObject({
      here: ["d2"],
      missing: ["d1"],
      found: 1,
      kind: "here",
    });
  });
});

test("an ISBN the person said is this book's finds it", () => {
  const books = [book("dune", [copy("d", "room")])];
  const result = compare(books, {
    scans: ["other"],
    same: { other: "dune" },
  });
  expect(result).toMatchObject({ here: ["d"], unknown: [] });
});

describe("a copy this check moved", () => {
  test("keeps its row, put right, and the numbers", () => {
    const books = [
      book("dune", [copy("d", null)]),
      book("emma", [copy("e", "room")]),
    ];
    const result = compare(books, {
      scans: ["emma"],
      moved: { d: "room", e: "study" },
    });
    expect(result).toMatchObject({
      missing: ["d"],
      elsewhere: ["e"],
      total: 1,
      open: 0,
      kind: "again",
    });
  });

  test("is open again once it is back at its place", () => {
    const books = [book("emma", [copy("e", "study")])];
    const result = compare(books, {
      scans: ["emma"],
      moved: { e: "study" },
    });
    expect(result).toMatchObject({ elsewhere: ["e"], open: 1 });
  });
});

describe("taking a book back", () => {
  const books = [
    book("dune", [copy("d1", "room"), copy("d2", "room"), copy("d3", "room")]),
    book("momo", [copy("m", "room")]),
  ];
  const without = (key: string, check: Partial<CheckInput>) => {
    const { rows } = compare(books, check);
    const row = rows.find((r) => r.key === key);
    if (!row?.book) throw new Error(`No row ${key}`);
    return compare(
      books,
      takeBack({ ...nothing, ...check }, rows, {
        key,
        book: row.book,
      }),
    );
  };

  test("removes its tick and its scans", () => {
    const check = { scans: ["momo", "dune", "momo"], ticked: ["m"] };
    expect(without("m", check)).toMatchObject({
      here: ["d1"],
      missing: ["d2", "d3", "m"],
    });
  });

  test("leaves the book's other copies found", () => {
    const check = { scans: ["dune", "dune", "momo"] };
    expect(without("d1", check)).toMatchObject({
      here: ["d2", "m"],
      missing: ["d1", "d3"],
    });
  });

  test("that was found through another edition's ISBN removes that too", () => {
    const check = { scans: ["other"], same: { other: "momo" } };
    expect(without("m", check)).toMatchObject({ here: [], unknown: [] });
  });
});
