import { describe, expect, test } from "vitest";
import { type FindInput, findGroups } from "./find-groups";

const own = (
  title: string,
  authors = ["Frank Herbert"],
  isbns: string[] = [],
) => ({ id: title, title, authors, isbns }) as never;

const candidate = (title: string, over: object = {}) =>
  ({
    title,
    authors: ["Frank Herbert"],
    isbn13: null,
    matches: [],
    ...over,
  }) as never;

const input: FindInput = {
  q: "dune",
  wish: false,
  open: [],
  owned: [],
  total: 0,
  wished: [],
  wishes: [],
  ownFailed: false,
  suggested: [],
  people: [],
  candidates: [],
  catalogueSilent: false,
  settled: true,
  commands: [{ key: "lend", label: "Lend a book" }],
  held: () => false,
};

const groups = (over: Partial<FindInput>) => findGroups({ ...input, ...over });
const keys = (over: Partial<FindInput>) =>
  groups(over).map((group) => group.heading);
const offered = (over: Partial<FindInput>) =>
  groups(over)
    .flatMap((group) => group.hits)
    .filter((hit) => hit.kind === "offered");

describe("findGroups", () => {
  test("orders own books, people, offers and commands", () => {
    expect(
      keys({
        q: "lend",
        owned: [own("Lendl")],
        total: 1,
        people: [{ id: "1", name: "Lena", member: false }],
        candidates: [candidate("Lending")],
      }),
    ).toEqual(["yours", "people", "offered", "do"]);
  });

  test("an empty field has the open books and what can be done", () => {
    const result = groups({
      q: " ",
      open: [{ book: { id: "a" } } as never],
      candidates: [candidate("Dune")],
    });
    expect(result.map((group) => group.heading)).toEqual(["open", "do"]);
  });

  test("shows six of one's own, then all in the Library", () => {
    const owned = Array.from({ length: 8 }, (_, i) => own(`Dune ${i}`));
    const [yours] = groups({ owned, total: 14 });
    expect(yours?.hits).toHaveLength(7);
    expect(yours?.hits.at(-1)).toMatchObject({ kind: "all", total: 14 });
  });

  test("does not offer what the household has", () => {
    const match = {
      reason: "isbn",
      book: { id: "x", title: "Dune" },
      copies: [{ location: null, loan: null }],
      files: [],
      borrowed: null,
    };
    expect(
      offered({ candidates: [candidate("Dune", { matches: [match] })] }),
    ).toEqual([]);
    expect(
      offered({
        owned: [own("Dune", ["Frank Herbert"])],
        total: 1,
        candidates: [candidate("DUNE")],
      }),
    ).toEqual([]);
    expect(
      offered({
        owned: [own("Other", [], ["9780441013593"])],
        total: 1,
        candidates: [candidate("Dune", { isbn13: "9780441013593" })],
      }),
    ).toEqual([]);
  });

  test("offers a found ISBN to add and to the wishlist", () => {
    const found = candidate("Dune", { isbn13: "9780441013593" });
    const q = "978-0-441-01359-3";
    expect(offered({ q, candidates: [found] }).map((hit) => hit.wish)).toEqual([
      false,
      true,
    ]);
    expect(offered({ q, wish: true, candidates: [found] })).toMatchObject([
      { wish: true },
    ]);
  });

  test("opened to wish for a book, every offer goes on the wishlist", () => {
    expect(
      offered({ wish: true, candidates: [candidate("Dune")] }),
    ).toMatchObject([{ wish: true }]);
  });

  test("with nothing found it suggests and offers to enter it", () => {
    const result = groups({ suggested: [own("Dune")], q: "dnue" });
    expect(result.map((group) => group.heading)).toEqual([
      "didYouMean",
      "notListed",
    ]);
  });

  test("says when the catalogues do not answer", () => {
    const result = groups({
      q: "dune",
      owned: [own("Dune")],
      total: 1,
      catalogueSilent: true,
    });
    expect(result.map((group) => group.heading)).toEqual(["yours", "silent"]);
    expect(result[1]?.hits.map((hit) => hit.key)).toEqual([
      "by-hand",
      "ask-catalogues",
    ]);
  });

  test("commands are those that match", () => {
    expect(keys({ q: "lend a" })).toContain("do");
    expect(keys({ q: "zzz" })).not.toContain("do");
  });

  const edition = (over: object = {}) =>
    candidate("Dune", {
      isbn13: "9780441013593",
      matches: [
        {
          reason: "title_author",
          book: { id: "x", title: "Dune", authors: ["Frank Herbert"] },
          copies: [{ location: { path: ["Study"] }, loan: null }],
          files: [],
          borrowed: null,
        },
      ],
      ...over,
    });

  test("shows the household's book when another edition was asked for", () => {
    const result = groups({
      q: "9780441013593",
      candidates: [edition()],
    });
    expect(result.map((group) => group.heading)).toEqual(["yours"]);
    expect(result[0]?.hits).toMatchObject([
      {
        kind: "held",
        book: { id: "x" },
        standing: { text: "here", place: "Study" },
      },
    ]);
  });

  test("does not show the household's book twice", () => {
    const result = groups({
      owned: [{ id: "x", title: "Dune", authors: [], isbns: [] } as never],
      total: 1,
      candidates: [edition()],
    });
    expect(result.flatMap((group) => group.hits)).toHaveLength(1);
  });

  test("a wished book is not offered, and its row says so", () => {
    const wish = {
      book: { id: "w", title: "Dune", authors: ["Frank Herbert"] },
    } as never;
    const match = {
      reason: "title_author",
      book: { id: "w", title: "Dune" },
      copies: [],
      files: [],
      borrowed: null,
    };
    const result = groups({
      q: "9780441013593",
      wishes: [wish],
      candidates: [edition({ matches: [match] })],
    });
    expect(result.flatMap((group) => group.hits)).toMatchObject([
      { kind: "wished", item: { book: { id: "w" } } },
    ]);
  });

  test("says that one's own search failed, without claiming nothing", () => {
    const result = groups({ q: "dnue", ownFailed: true });
    expect(result.map((group) => group.heading)).toEqual(["failed"]);
  });
});
