import { createTestApp } from "@hootshelf/server/test";
import { expect } from "vitest";
import { waitingCount } from "../queue-list.ts";
import { sync } from "../sync.ts";
import { queueHousehold, tablesOf } from "./fixture.ts";

export const setup = () => queueHousehold(createTestApp());
export type Household = Awaited<ReturnType<typeof setup>>;

/** Back online: a run leaves the copy equal to the server's, nothing waiting. */
export async function expectSynced(h: Household) {
  h.net.fault = () => undefined;
  expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
  expect(tablesOf(h.db)).toEqual(await h.serverTables());
  expect(waitingCount(h.db)).toBe(0);
}
