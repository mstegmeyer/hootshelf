import { createTestApp } from "@hootshelf/server/test";
import { eq, sql } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";
import { getBook, listLibrary } from "./library.ts";
import {
  applyPull,
  hasLoaded,
  pullRequest,
  RefusedPull,
  sharedFormat,
  syncFormat,
} from "./pull.ts";
import { type LocalDb, meta, prepareLocalDb } from "./schema.ts";
import {
  localCopy,
  ok,
  pullInto,
  signInAdmin,
  tablesOf,
} from "./test/fixture.ts";
import { getVersion, subscribe } from "./version.ts";

async function setup() {
  const { admin } = await signInAdmin(createTestApp());
  const add = (title: string, isbn: string) =>
    ok(
      admin.api.books.$post({
        json: {
          title,
          subtitle: `${title}, the subtitle`,
          authors: ["Frank Herbert"],
          isbns: [isbn],
          copy: {},
        },
      }),
    );
  const dune = await add("Dune", "9780441013593");
  const momo = await add("Momo", "9783522202107");
  return { admin, dune, momo, db: localCopy() };
}

const changes = (db: LocalDb) =>
  db.get<{ n: number }>(sql`select total_changes() as n`).n;

test("the newest format that app and server both know is taken, down to the one of 1.0.0", () => {
  expect(sharedFormat([8, 9, 10, 11, 12])).toBe(11);
  expect(sharedFormat([8, 9, 10])).toBe(10);
  expect(sharedFormat([8, 9])).toBe(9);
  expect(sharedFormat([3, 4, 5, 6, 7, 8])).toBe(8);
  expect(sharedFormat([7])).toBeUndefined();
  expect(sharedFormat([12])).toBeUndefined();
});

describe("pull", () => {
  test("is refused whole when the server names a file the phone cannot safely write", async () => {
    const { admin, db } = await setup();
    await pullInto(db, admin.api);
    const before = [tablesOf(db), pullRequest(db)];
    const answer = await ok(
      admin.api.sync.pull.$post({ json: { format: syncFormat, have: {} } }),
    );
    const id = "0b9e7c1a-1111-4222-8333-444455556666";
    const file = { id, format: "epub" };
    const track = { id, fileId: id, position: 0, path: "Dune/01.mp3" };
    const answerWith = (
      name: "bookFile" | "audioTrack",
      row: Record<string, string | number | null>,
    ) => ({
      ...answer,
      tables: {
        ...answer.tables,
        [name]: {
          hash: "new",
          columns: Object.keys(row),
          rows: [Object.values(row)],
        },
      },
    });

    for (const [name, row] of [
      ["bookFile", { ...file, id: "../../SQLite/hootshelf" }],
      ["bookFile", { ...file, id: null }],
      ["bookFile", { ...file, format: "db/../x" }],
      ["bookFile", { ...file, format: "" }],
      ["audioTrack", { ...track, fileId: ".." }],
      ["audioTrack", { ...track, position: "../0" }],
      ["audioTrack", { ...track, position: -1 }],
      ["audioTrack", { ...track, position: 0.5 }],
      ["audioTrack", { ...track, path: "Dune/01" }],
      ["audioTrack", { ...track, path: "Dune/01.mp3/../x" }],
      ["audioTrack", { ...track, path: null }],
    ] as const) {
      expect(
        () => applyPull(db, answerWith(name, row)),
        JSON.stringify(row),
      ).toThrow(RefusedPull);
    }
    expect([tablesOf(db), pullRequest(db)]).toEqual(before);

    // A later server may know formats and endings this app does not.
    applyPull(db, answerWith("bookFile", { ...file, format: "kfx" }));
    applyPull(db, answerWith("audioTrack", { ...track, path: "Dune/01.FLAC" }));
  });

  test("a copy has loaded once a pull filled it, until one of its tables is rebuilt", async () => {
    const { admin, db } = await setup();
    expect(hasLoaded(db)).toBe(false);
    await pullInto(db, admin.api);
    expect(hasLoaded(db)).toBe(true);

    const olderApp = () =>
      db
        .update(meta)
        .set({ value: "tables of an older app" })
        .where(eq(meta.key, "schema"))
        .run();
    // A new column keeps the rows, so the copy still counts.
    db.run(sql`drop index "book_series_id_idx"`);
    db.run(sql`alter table "book" drop column "series_position"`);
    olderApp();
    prepareLocalDb(db);
    expect(hasLoaded(db)).toBe(true);

    // A changed column's type empties its table.
    db.run(sql`drop table "contact"`);
    db.run(sql`create table "contact" ("id" text primary key, "name" integer)`);
    olderApp();
    prepareLocalDb(db);
    expect(hasLoaded(db)).toBe(false);
  });

  test("a pull of an empty library counts as loaded", async () => {
    const { admin } = await signInAdmin(createTestApp());
    const db = localCopy();
    await pullInto(db, admin.api);
    expect(hasLoaded(db)).toBe(true);
  });

  test("asks for everything first, then sends the hashes it holds", async () => {
    const { admin, db } = await setup();
    expect(pullRequest(db)).toEqual({ format: syncFormat, have: {} });

    const response = await ok(
      admin.api.sync.pull.$post({ json: pullRequest(db) }),
    );
    expect(applyPull(db, response)).toEqual(Object.keys(response.tables));
    expect(pullRequest(db)).toEqual({
      format: syncFormat,
      have: Object.fromEntries(
        Object.entries(response.tables).map(([name, t]) => [name, t.hash]),
      ),
    });
  });

  test("rewrites nothing and tells no one when nothing changed", async () => {
    const { admin, db } = await setup();
    await pullInto(db, admin.api);
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    const version = getVersion();
    const before = changes(db);

    expect(await pullInto(db, admin.api)).toEqual([]);
    expect(changes(db)).toBe(before);
    expect(getVersion()).toBe(version);
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  test("tells no one even when it changed something: its caller does after committing", async () => {
    const { admin, db, dune } = await setup();
    await pullInto(db, admin.api);
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    const version = getVersion();

    await ok(
      admin.api.reading.books[":bookId"].$put({
        param: { bookId: dune.id },
        json: { status: "want", date: "2026-11-01" },
      }),
    );
    expect(await pullInto(db, admin.api)).toEqual(["reading"]);
    expect(getVersion()).toBe(version);
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  test("drops a book the server deleted", async () => {
    const { admin, db, dune, momo } = await setup();
    await pullInto(db, admin.api);
    expect(getBook(db, dune.id)).not.toBeNull();

    await ok(
      admin.api.books[":id"].copies[":copyId"].$delete({
        param: { id: dune.id, copyId: dune.copies[0]?.id ?? "" },
      }),
    );
    expect(await pullInto(db, admin.api)).toEqual([
      "book",
      "bookIdentifier",
      "copy",
    ]);
    expect(getBook(db, dune.id)).toBeNull();
    expect(listLibrary(db, admin.id).items.map((b) => b.id)).toEqual([momo.id]);
  });

  test("ignores tables and columns it does not know and stores missing ones as null", async () => {
    const { admin, db, dune } = await setup();
    const response = await ok(
      admin.api.sync.pull.$post({ json: { format: syncFormat } }),
    );
    const book = response.tables.book;
    if (!book?.columns || !book.rows) throw new Error("no books pulled");
    const subtitle = book.columns.indexOf("subtitle");
    response.tables.book = {
      hash: book.hash,
      columns: [...book.columns.filter((c) => c !== "subtitle"), "mood"],
      rows: book.rows.map((row) => [
        ...row.filter((_, i) => i !== subtitle),
        "cheerful",
      ]),
    };
    response.tables.shelfLabel = {
      hash: "label-hash",
      columns: ["id", "text"],
      rows: [["label-1", "Science fiction"]],
    };

    expect(applyPull(db, response)).not.toContain("shelfLabel");
    expect(getBook(db, dune.id)).toMatchObject({
      title: "Dune",
      subtitle: null,
    });
    expect(pullRequest(db).have).not.toHaveProperty("shelfLabel");
  });

  test("refuses a pull of a format it was not made for", () => {
    const db = localCopy();
    expect(() => applyPull(db, { format: syncFormat + 1, tables: {} })).toThrow(
      "sync format",
    );
  });
});
