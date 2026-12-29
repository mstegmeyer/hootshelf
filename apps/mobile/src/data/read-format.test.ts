import { createTestApp } from "@hootshelf/server/test";
import { describe, expect, test } from "vitest";
import { finishBook, setReview } from "./queue.ts";
import { formatsToAsk } from "./read-format.ts";
import { sync } from "./sync.ts";
import { addPdf, pullInto, queueHousehold } from "./test/fixture.ts";

async function setup() {
  const h = await queueHousehold(createTestApp());
  const { momo, dune } = h.books;
  await addPdf(h.admin.api, momo);
  await pullInto(h.db, h.admin.api);
  const finish = (bookId: string) =>
    finishBook(h.db, h.actor, { bookId, date: "2026-11-20" });
  const ask = (bookId: string) => formatsToAsk(h.db, h.admin.id, bookId);
  /** A run, which also learns what the server can do. */
  const run = () => sync(h.db, h.server);
  return { ...h, momo, dune, finish, ask, run };
}

describe("asking how a book was read", () => {
  test("offers the forms the household has when there are several", async () => {
    const h = await setup();
    await h.run();
    expect(h.ask(h.momo)).toEqual([]);
    h.finish(h.momo);
    expect(h.ask(h.momo)).toEqual(["print", "ebook"]);
  });

  test("does not ask when the format is filled in", async () => {
    const h = await setup();
    await h.run();
    h.finish(h.dune);
    expect(h.ask(h.dune)).toEqual([]);

    const readingId = h.finish(h.momo);
    setReview(h.db, h.actor, { bookId: h.momo, readingId, format: "print" });
    expect(h.ask(h.momo)).toEqual([]);
  });

  test("does not ask about a single form that was cleared", async () => {
    const h = await setup();
    await h.run();
    const readingId = h.finish(h.dune);
    setReview(h.db, h.actor, { bookId: h.dune, readingId, format: null });
    expect(h.ask(h.dune)).toEqual([]);
  });

  test("does not ask while the server is not known to keep formats", async () => {
    const h = await setup();
    h.finish(h.momo);
    expect(h.ask(h.momo)).toEqual([]);
  });
});
