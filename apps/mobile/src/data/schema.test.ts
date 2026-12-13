import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { librarySummary } from "./library.ts";
import { pullRequest, syncFormat } from "./pull.ts";
import { setReadingStatus, waitingCount } from "./queue.ts";
import {
  book,
  meta,
  prepareLocalDb,
  readingProgress,
  setting,
} from "./schema.ts";
import { localCopy, ok, pullInto, signInAdmin } from "./test/fixture.ts";

async function pulledCopy() {
  const { admin } = await signInAdmin(createTestApp());
  await ok(
    admin.api.books.$post({ json: { title: "Dune", authors: [], copy: {} } }),
  );
  const db = localCopy();
  await pullInto(db, admin.api);
  return { db, api: admin.api };
}

describe("local schema", () => {
  test("keeps the copy when the app starts again", async () => {
    const { db } = await pulledCopy();
    prepareLocalDb(db);
    expect(librarySummary(db).books).toBe(1);
  });

  test("empties the copy when the tables changed, so the next pull refills it", async () => {
    const { db, api } = await pulledCopy();
    db.update(meta)
      .set({ value: "tables of an older app" })
      .where(eq(meta.key, "schema"))
      .run();

    prepareLocalDb(db);
    expect(db.select().from(book).all()).toEqual([]);
    expect(pullRequest(db)).toEqual({ format: syncFormat, have: {} });

    await pullInto(db, api);
    expect(librarySummary(db).books).toBe(1);
  });

  test("holds durations and time entries, which sync format 2 carries", async () => {
    const { admin } = await signInAdmin(createTestApp());
    const listened = await ok(
      admin.api.books.$post({
        json: {
          title: "Dune",
          authors: [],
          duration: 36_000_000,
          copy: {},
        },
      }),
    );
    await ok(
      admin.api.reading.books[":bookId"].$put({
        param: { bookId: listened.id },
        json: { status: "reading", date: "2026-03-01" },
      }),
    );
    await ok(
      admin.api.reading.books[":bookId"].progress.$post({
        param: { bookId: listened.id },
        json: { date: "2026-03-02", time: 21_600_000 },
      }),
    );
    const db = localCopy();
    expect(pullRequest(db).format).toBe(2);

    await pullInto(db, admin.api);
    expect(db.select().from(book).get()?.duration).toBe(36_000_000);
    expect(db.select().from(readingProgress).get()).toMatchObject({
      page: null,
      time: 21_600_000,
    });
  });

  test("rebuilds a copy of an older app and keeps what only the phone knows", async () => {
    const { db, api } = await pulledCopy();
    const [{ id: bookId }] = db.select({ id: book.id }).from(book).all();
    setReadingStatus(
      db,
      { userId: "admin", newId: () => crypto.randomUUID() },
      { bookId, status: "want", date: "2026-11-20" },
    );
    db.insert(setting).values({ key: "theme", value: "dark" }).run();
    db.update(meta)
      .set({ value: "tables of format 1" })
      .where(eq(meta.key, "schema"))
      .run();

    prepareLocalDb(db);
    expect(db.select().from(book).all()).toEqual([]);
    expect(waitingCount(db)).toBe(1);
    expect(db.select().from(setting).all()).toHaveLength(1);

    await pullInto(db, api);
    expect(librarySummary(db).books).toBe(1);
  });
});
