import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { librarySummary } from "./library.ts";
import { pullRequest, syncFormat } from "./pull.ts";
import { book, meta, prepareLocalDb } from "./schema.ts";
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
});
