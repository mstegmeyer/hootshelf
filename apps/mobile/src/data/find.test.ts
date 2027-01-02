import { createTestApp } from "@hootshelf/server/test";
import { beforeAll, describe, expect, test } from "vitest";
import {
  catalogueAsk,
  findBooks,
  foundParts,
  keepsIsbn,
  offered,
  whereOf,
} from "./find.ts";
import { listCurrent } from "./reading.ts";
import type { LocalDb } from "./schema.ts";
import {
  buildLibrary,
  type Library,
  localCopy,
  pullInto,
} from "./test/fixture.ts";

let db: LocalDb;
let library: Library;

beforeAll(async () => {
  library = await buildLibrary(createTestApp());
  db = localCopy();
  await pullInto(db, library.admin.api);
});

const me = () => library.admin.id;
const titles = (books: { title: string }[]) => books.map((book) => book.title);

describe("findBooks", () => {
  test("titles that start with the text come first, then by title", () => {
    const { mine, total } = findBooks(db, me(), "dun");
    // The last one by its series.
    expect(titles(mine)).toEqual(["Dune", "dune messiah", "100% Fun_Facts"]);
    expect(total).toBe(3);
  });

  test("finds by author and by ISBN", () => {
    expect(findBooks(db, me(), "frank herbert").total).toBe(2);
    expect(findBooks(db, me(), "9780441013593").mine[0]?.title).toBe("Dune");
  });

  test("offers what is close only when nothing is found", () => {
    expect(findBooks(db, me(), "dnue")).toMatchObject({ mine: [], total: 0 });
    expect(findBooks(db, me(), "dnue").close[0]?.title).toBe("Dune");
    expect(findBooks(db, me(), "dune").close).toEqual([]);
    expect(findBooks(db, me(), "  ")).toEqual({
      mine: [],
      total: 0,
      close: [],
    });
  });

  test("leaves out books that are about to go", () => {
    const dune = findBooks(db, me(), "dune").mine[0];
    const isHeld = (id: string) => id === dune?.id;
    expect(titles(findBooks(db, me(), "dun", isHeld).mine)).toEqual([
      "dune messiah",
      "100% Fun_Facts",
    ]);
  });

  test("says where each book is", () => {
    const [dune, messiah] = findBooks(db, me(), "dun").mine;
    expect(messiah?.where).toEqual({ kind: "lent", name: "Lena" });
    expect(dune?.where).toMatchObject({ kind: expect.any(String) });
  });
});

describe("whereOf", () => {
  const item = () => findBooks(db, me(), "dun").mine[0];
  const read = (page: number | null) => {
    const [current] = listCurrent(db, me()).items;
    if (!current) throw new Error("nothing is read");
    return { ...current, page, book: { ...current.book, pageCount: 896 } };
  };
  const book = (changes: object) => {
    const found = item();
    if (!found) throw new Error("no book");
    return {
      ...found,
      lentTo: null,
      locationPath: [],
      files: [],
      ...changes,
    };
  };

  test("a lent book says so before anything else", () => {
    expect(
      whereOf(book({ lentTo: "Lena", locationPath: ["Study"] }), read(412)),
    ).toEqual({ kind: "lent", name: "Lena" });
  });

  test("then the page, the place, the file, or nothing", () => {
    const placed = book({ locationPath: ["Study", "Shelf A"] });
    expect(whereOf(placed, read(412))).toEqual({
      kind: "reading",
      page: 412,
      pageCount: 896,
    });
    expect(whereOf(placed, undefined)).toEqual({
      kind: "place",
      path: ["Study", "Shelf A"],
    });
    const file = book({ files: [{ id: "f", createdAt: 0 }] });
    expect(whereOf(file, undefined)).toEqual({ kind: "file" });
    expect(whereOf(book({}), undefined)).toEqual({ kind: "none" });
  });
});

describe("offered", () => {
  const candidate = (
    title: string,
    isbn13: string | null,
    matches: { book: { id: string; title: string }; reason: string }[] = [],
  ) => ({ title, isbn13, matches });

  test("leaves out what is in the library already", () => {
    const mine = new Set(["9780441013593", "b1"]);
    const candidates = [
      candidate("Dune", "9780441013593"),
      candidate("Momo", null, [
        { book: { id: "b1", title: "Momo" }, reason: "title" },
      ]),
      // Another volume is only offered, so it can still be added.
      candidate("Saga (Band 2)", null, [
        { book: { id: "b1", title: "Saga (Band 1)" }, reason: "title" },
      ]),
      candidate("Emma", "9780141439587"),
    ];
    expect(titles(offered(candidates, mine))).toEqual([
      "Saga (Band 2)",
      "Emma",
    ]);
  });

  test("at most ten", () => {
    const many = Array.from({ length: 14 }, (_, n) => candidate(`${n}`, null));
    expect(offered(many, new Set())).toHaveLength(10);
  });
});

describe("catalogueAsk", () => {
  test("asks for an ISBN at once, for words after a rest", () => {
    expect(catalogueAsk("978-0-441-01359-3")).toEqual({
      kind: "isbn",
      value: "9780441013593",
      restMs: 0,
    });
    expect(catalogueAsk(" dun ")).toEqual({
      kind: "title",
      value: "dun",
      restMs: 600,
    });
  });

  test("asks nothing under three letters", () => {
    expect(catalogueAsk("du")).toBeNull();
    expect(catalogueAsk("   ")).toBeNull();
  });
});

describe("foundParts", () => {
  test("marks what was typed, whatever its case and accents", () => {
    expect(foundParts("Dune Messiah", "dun")).toEqual([
      { text: "Dun", found: true },
      { text: "e Messiah", found: false },
    ]);
    expect(foundParts("Émile Zola", "emile")).toEqual([
      { text: "Émile", found: true },
      { text: " Zola", found: false },
    ]);
    expect(foundParts("Strauß", "auss")).toEqual([
      { text: "Str", found: false },
      { text: "auß", found: true },
    ]);
  });

  test("leaves a text without the words as it is", () => {
    expect(foundParts("Momo", "dune")).toEqual([
      { text: "Momo", found: false },
    ]);
    expect(foundParts("Momo", "")).toEqual([{ text: "Momo", found: false }]);
  });
});

describe("keepsIsbn", () => {
  const isbn = catalogueAsk("9783551551672");

  test("offers to keep an ISBN the phone does not know while the server is away", () => {
    expect(keepsIsbn(isbn, false, 0)).toBe("9783551551672");
  });

  test("does not with a server, a book of the library, or words", () => {
    expect(keepsIsbn(isbn, true, 0)).toBeNull();
    expect(keepsIsbn(isbn, false, 1)).toBeNull();
    expect(keepsIsbn(catalogueAsk("Momo"), false, 0)).toBeNull();
  });
});
