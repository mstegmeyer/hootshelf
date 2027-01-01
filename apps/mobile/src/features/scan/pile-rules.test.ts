import { describe, expect, test } from "vitest";
import type { BookMatch, Candidate } from "../books/add-book-flow.ts";
import {
  buttonWords,
  commonDestination,
  dropsByItself,
  editionOf,
  isYours,
  pileListHeight,
  scanOutcome,
  spineShape,
} from "./pile-rules.ts";

const match = (over: Partial<Record<string, unknown>> = {}) =>
  ({
    book: { id: "b", title: "Dune" },
    reason: "isbn",
    copies: [{ id: "c" }],
    files: [],
    borrowed: null,
    reading: null,
    ...over,
  }) as unknown as BookMatch;

const library = {
  kind: "library",
  locationId: "s",
  format: null,
} as const;

describe("isYours", () => {
  test("a copy, a file or a borrowed book is the household's", () => {
    expect(isYours(match(), library)).toBe(true);
    expect(isYours(match({ copies: [], files: [{}] }), library)).toBe(true);
    expect(isYours(match({ copies: [], borrowed: {} }), library)).toBe(true);
    expect(isYours(match({ copies: [] }), library)).toBe(false);
    expect(isYours(null, library)).toBe(false);
  });

  test("a wish is there once it is wished for", () => {
    const wished = match({ copies: [], reading: { status: "want" } });
    expect(isYours(wished, { kind: "reading-list" })).toBe(true);
    expect(isYours(wished, library)).toBe(false);
  });

  test("not as long as it is the one more that was asked for", () => {
    expect(isYours(match(), { ...library, had: 1 })).toBe(false);
    expect(isYours(match({ copies: [{}, {}] }), { ...library, had: 1 })).toBe(
      true,
    );
  });
});

test("only what the pile put there leaves it by itself", () => {
  const own = { ...library, pile: true } as const;
  expect(dropsByItself(match(), own)).toBe(true);
  // Kept from a card, Find, a share or an older version: maybe a second copy.
  expect(dropsByItself(match(), library)).toBe(false);
  expect(dropsByItself(match(), { ...own, had: 1 })).toBe(false);
});

describe("commonDestination", () => {
  const borrowed = (name: string, borrowedOn: string) =>
    ({ kind: "borrowed", contact: { name }, borrowedOn }) as const;

  test("names where all entries go", () => {
    expect(commonDestination([])).toBeUndefined();
    expect(
      commonDestination([library, { ...library, had: 1, format: "ebook" }]),
    ).toEqual(library);
    expect(
      commonDestination([
        borrowed("Lena", "2027-01-01"),
        borrowed("Lena", "2027-01-02"),
      ]),
    ).toMatchObject({ kind: "borrowed" });
  });

  test("is null where they differ", () => {
    const wish = { kind: "reading-list" } as const;
    expect(commonDestination([library, wish])).toBeNull();
    expect(
      commonDestination([library, { ...library, locationId: "t" }]),
    ).toBeNull();
    expect(
      commonDestination([
        borrowed("Lena", "2027-01-01"),
        borrowed("Ben", "2027-01-01"),
      ]),
    ).toBeNull();
  });
});

describe("scanOutcome", () => {
  const pile = [{ isbn13: "9780441013593" }];
  test("says what a scan leads to", () => {
    const at = (isbn13: string | null, owned: BookMatch | null = null) =>
      scanOutcome(isbn13, pile, owned, library);
    expect(at(null)).toBe("notIsbn");
    expect(at("9780441013593", match())).toBe("onPile");
    expect(at("9780140328721", match())).toBe("owned");
    expect(at("9780140328721")).toBe("add");
  });
});

describe("editionOf", () => {
  const found = (matches: BookMatch[]) =>
    ({ title: "Dune", matches }) as unknown as Candidate;

  test("takes the one certain book without asking", () => {
    const own = match();
    expect(editionOf(found([own]), undefined).match).toBe(own);
    expect(editionOf(found([]), undefined).match).toBeNull();
  });

  test("asks where it is not certain, until there is an answer", () => {
    const like = match({
      reason: "title",
      book: { id: "l", title: "Dune Messiah" },
    });
    expect(editionOf(found([like]), undefined).match).toBeUndefined();
    expect(editionOf(found([like]), "l").match).toBe(like);
    expect(editionOf(found([like]), null).match).toBeNull();
  });
});

describe("buttonWords", () => {
  const words = (
    destination: Parameters<typeof buttonWords>[0]["destination"],
    over: Partial<Parameters<typeof buttonWords>[0]> = {},
  ) =>
    buttonWords({
      destination,
      count: 4,
      failed: 0,
      reachable: true,
      person: null,
      ...over,
    });

  test("follows the destination", () => {
    expect(words(library)).toEqual(["put", {}]);
    expect(words({ kind: "reading-list" })).toEqual(["wish", {}]);
    const borrowed = {
      kind: "borrowed",
      contact: { name: "Lena" },
      borrowedOn: "2027-01-01",
    } as const;
    expect(words(borrowed, { person: "Lena" })).toEqual([
      "borrowed",
      { person: "Lena" },
    ]);
    expect(words(borrowed)).toEqual(["borrowedNobody", {}]);
  });

  test("only adds where the entries go to different places", () => {
    expect(words(null)).toEqual(["add", {}]);
    expect(words(null, { reachable: false })).toEqual(["keep", {}]);
  });

  test("says what waits and what did not go", () => {
    expect(words(library, { reachable: false })).toEqual(["keep", {}]);
    expect(words(library, { failed: 4 })).toEqual(["retry", {}]);
    // With a new one on top, the button is for all of them.
    expect(words(library, { failed: 2 })).toEqual(["put", {}]);
  });
});

test("a spine's shape follows its pages and its place in the stack", () => {
  expect(spineShape(896, 1)).toEqual({ width: 212, height: 32, shift: 9 });
  expect(spineShape(120, 6)).toEqual({ width: 222, height: 20, shift: 0 });
  expect(spineShape(null, 0).height).toBeGreaterThanOrEqual(20);
});

describe("pileListHeight", () => {
  const spine = { height: 24, lines: 1 };

  test("is as high as its spines and the gaps between them", () => {
    expect(pileListHeight([spine, spine, spine], 1, 800)).toBe(74);
  });

  test("grows with large text and with a spine that says why it stayed", () => {
    expect(pileListHeight([spine], 2, 800)).toBe(36);
    expect(pileListHeight([{ height: 24, lines: 3 }], 1, 800)).toBe(54);
  });

  test("is at most its share of the window", () => {
    expect(pileListHeight(Array(100).fill(spine), 1, 800)).toBe(400);
  });
});
