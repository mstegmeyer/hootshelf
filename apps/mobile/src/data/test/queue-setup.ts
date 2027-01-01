import { createTestApp } from "@hootshelf/server/test";
import { expect } from "vitest";
import { waitingCount } from "../queue-list.ts";
import { listWanted } from "../reading.ts";
import type { LocalDb } from "../schema.ts";
import { sync } from "../sync.ts";
import { ok, pullInto, queueHousehold, tablesOf } from "./fixture.ts";

export const setup = () => queueHousehold(createTestApp());
export type Household = Awaited<ReturnType<typeof setup>>;

/** Back online: a run leaves the copy equal to the server's, nothing waiting. */
export async function expectSynced(h: Household) {
  h.net.fault = () => undefined;
  expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
  expect(tablesOf(h.db)).toEqual(await h.serverTables());
  expect(waitingCount(h.db)).toBe(0);
}

/**
 * The household with Momo, The Hobbit and Letters wanted by the admin, in this
 * order and never in the same moment, and Emma, which nobody reads.
 */
export async function setupWanting() {
  let at = Date.now() - 3_600_000;
  const clock = { now: () => ++at };
  const h = await queueHousehold(createTestApp({}, { clock }));
  for (const bookId of [h.books.momo, h.books.hobbit, h.books.letters]) {
    await ok(
      h.admin.api.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status: "want", date: "2026-11-01" },
      }),
    );
  }
  const { id: emma } = await ok(
    h.admin.api.books.$post({ json: { title: "Emma", authors: [], copy: {} } }),
  );
  await pullInto(h.db, h.admin.api);
  /** The wanted books in reach as a phone shows them, by id. */
  const wanted = (db: LocalDb = h.db) =>
    listWanted(db, h.admin.id, "within").items.map(({ book }) => book.id);
  return { ...h, books: { ...h.books, emma }, wanted };
}
