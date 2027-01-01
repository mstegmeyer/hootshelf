import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { meta, prepareLocalDb } from "./schema.ts";
import { wipe } from "./sync.ts";
import { localCopy, ok, pullInto, signInAdmin } from "./test/fixture.ts";
import {
  bookIdForIsbn,
  getToAdd,
  isStillListed,
  keepToAdd,
  listToAdd,
  markToAdd,
  removeToAdd,
  setDestination,
  toAddCount,
} from "./to-add.ts";
import { getVersion } from "./version.ts";

const fox = "9780140328721";
const hobbit = "9780547928227";

function listWithTwo() {
  const db = localCopy();
  const first = keepToAdd(db, {
    isbn13: fox,
    destination: { kind: "library", locationId: "shelf", format: "paperback" },
    scannedAt: 1,
  });
  const second = keepToAdd(db, {
    isbn13: hobbit,
    destination: {
      kind: "borrowed",
      contact: { name: "Lena" },
      borrowedOn: "2026-11-20",
    },
    scannedAt: 2,
  });
  return { db, first, second };
}

describe("To add list", () => {
  test("keeps scanned books in the order they were scanned until each is removed", () => {
    const { db, first, second } = listWithTwo();
    expect(listToAdd(db).map((entry) => entry.isbn13)).toEqual([fox, hobbit]);
    expect(toAddCount(db)).toBe(2);
    expect(getToAdd(db, second)).toEqual({
      seq: second,
      isbn13: hobbit,
      destination: {
        kind: "borrowed",
        contact: { name: "Lena" },
        borrowedOn: "2026-11-20",
      },
      scannedAt: 2,
    });

    const before = getVersion();
    removeToAdd(db, first);
    expect(getVersion()).toBeGreaterThan(before);
    expect(listToAdd(db).map((entry) => entry.seq)).toEqual([second]);
    expect(getToAdd(db, first)).toBeNull();
    expect(toAddCount(db)).toBe(1);
  });

  test("knows an entry that has gone, also when its number is used again", () => {
    const { db, second } = listWithTwo();
    const entry = { seq: second, scannedAt: 2 };
    expect(isStillListed(db, entry)).toBe(true);
    removeToAdd(db, second);
    expect(isStillListed(db, entry)).toBe(false);
    const again = keepToAdd(db, {
      isbn13: fox,
      destination: { kind: "reading-list" },
      scannedAt: 3,
    });
    expect(again).toBe(second);
    expect(isStillListed(db, entry)).toBe(false);
  });

  test("survives the copy being changed for new local tables", () => {
    const { db } = listWithTwo();
    db.update(meta)
      .set({ value: "tables of an older app" })
      .where(eq(meta.key, "schema"))
      .run();
    prepareLocalDb(db);
    expect(toAddCount(db)).toBe(2);
  });

  test("goes with everything else when signing out", () => {
    const { db } = listWithTwo();
    wipe(db);
    expect(listToAdd(db)).toEqual([]);
  });
});

test("finds the book an ISBN belongs to in the phone's copy, whether owned or not", async () => {
  const { admin } = await signInAdmin(createTestApp());
  const owned = await ok(
    admin.api.books.$post({
      json: { title: "Fantastic Mr. Fox", authors: [], isbns: [fox], copy: {} },
    }),
  );
  const wanted = await ok(
    admin.api.books.$post({
      json: {
        title: "The Hobbit",
        authors: [],
        isbns: [hobbit],
        wantToRead: true,
      },
    }),
  );
  const db = localCopy();
  await pullInto(db, admin.api);

  expect(bookIdForIsbn(db, fox)).toBe(owned.id);
  expect(bookIdForIsbn(db, hobbit)).toBe(wanted.id);
  expect(bookIdForIsbn(db, "9783257229530")).toBeNull();
});

test("a new destination reaches the named entries alone", () => {
  const { db, first, second } = listWithTwo();
  keepToAdd(db, {
    isbn13: fox,
    destination: { kind: "reading-list", had: 1 },
    scannedAt: 3,
  });
  const third = listToAdd(db)[2]?.seq ?? 0;

  setDestination(db, [second, third], {
    kind: "library",
    locationId: "attic",
    format: null,
  });

  expect(getToAdd(db, first)?.destination).toMatchObject({
    locationId: "shelf",
  });
  expect(getToAdd(db, second)?.destination).toEqual({
    kind: "library",
    locationId: "attic",
    format: null,
  });
  // "One more copy" stays said wherever the book goes.
  expect(getToAdd(db, third)?.destination).toEqual({
    kind: "library",
    locationId: "attic",
    format: null,
    had: 1,
  });
});

test("what the pile says of an entry stays through a new destination", () => {
  const { db, first } = listWithTwo();
  markToAdd(db, first, 2);

  setDestination(db, [first], { kind: "reading-list" });

  expect(getToAdd(db, first)?.destination).toEqual({
    kind: "reading-list",
    had: 2,
    pile: true,
  });
});
