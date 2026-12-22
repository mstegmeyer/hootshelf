import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { book, copy, reading, user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";
import { finish } from "../reading/service.ts";
import { addCopy } from "./copies.ts";
import { createBook } from "./service.ts";

const at = Date.UTC(2026, 2, 4, 10, 30);

describe("times taken from the clock", () => {
  async function adminOf() {
    const clock = testClock(at);
    const app = createTestApp({}, { clock });
    await app.setupAdmin();
    const admin = app.db.select({ id: user.id }).from(user).get();
    if (!admin) throw new Error("Set up the admin first");
    return { ...app, userId: admin.id, clock };
  }

  it("createBook stamps the book and its copy", async () => {
    const { db, userId, clock } = await adminOf();
    const id = createBook(
      db,
      userId,
      { title: "Clocked", copy: { format: "paperback" } },
      clock,
    );
    const row = db.select().from(book).where(eq(book.id, id)).get();
    expect(row?.createdAt).toBe(at);
    expect(row?.updatedAt).toBe(at);
    const copyRow = db.select().from(copy).where(eq(copy.bookId, id)).get();
    expect(copyRow?.createdAt).toBe(at);
  });

  it("addCopy stamps the copy", async () => {
    const { db, userId, clock } = await adminOf();
    const id = createBook(db, userId, { title: "Clocked" }, clock);
    clock.advance(5000);
    addCopy(db, clock, userId, id, { format: "hardcover" });
    const copyRow = db.select().from(copy).where(eq(copy.bookId, id)).get();
    expect(copyRow?.createdAt).toBe(at + 5000);
  });

  it("finish stamps the new reading", async () => {
    const { db, userId, clock } = await adminOf();
    const id = createBook(db, userId, { title: "Clocked" }, clock);
    clock.advance(7000);
    finish(db, clock, userId, id, { date: null });
    const row = db.select().from(reading).where(eq(reading.bookId, id)).get();
    expect(row?.createdAt).toBe(at + 7000);
    expect(row?.updatedAt).toBe(at + 7000);
  });
});
