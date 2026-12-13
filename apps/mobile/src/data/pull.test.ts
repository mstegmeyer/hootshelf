import { createTestApp } from "@hootshelf/server/test";
import { sql } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";
import { getBook, listLibrary } from "./library.ts";
import { applyPull, pullRequest, syncFormat } from "./pull.ts";
import type { LocalDb } from "./schema.ts";
import { localCopy, ok, pullInto, signInAdmin } from "./test/fixture.ts";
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

describe("pull", () => {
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

  test("tells subscribers once after a pull that changed something", async () => {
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
    expect(getVersion()).toBe(version + 1);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    await ok(
      admin.api.reading.books[":bookId"].$delete({
        param: { bookId: dune.id },
      }),
    );
    await pullInto(db, admin.api);
    expect(listener).toHaveBeenCalledTimes(1);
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
