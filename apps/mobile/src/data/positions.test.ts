import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import {
  positionToOpen,
  savePosition,
  syncPositions,
  unsentPositionCount,
} from "./positions.ts";
import { listRefused, waitingCount } from "./queue.ts";
import { meta, prepareLocalDb, readingPosition } from "./schema.ts";
import { wipe } from "./sync.ts";
import { addPdf, localCopy, ok, queueHousehold } from "./test/fixture.ts";

async function setup() {
  const h = await queueHousehold(createTestApp());
  const files = {
    dune: await addPdf(h.admin.api, h.books.dune),
    momo: await addPdf(h.admin.api, h.books.momo),
  };
  // Another device of the admin's, straight to the server.
  const put = (
    fileId: string,
    locator: string,
    fraction: number,
    reachedAt: number,
  ) =>
    ok(
      h.admin.api.reading.positions[":fileId"].$put({
        param: { fileId },
        json: { locator, fraction, reachedAt },
      }),
    );
  const onServer = async () =>
    (await ok(h.admin.api.reading.positions.$get({ query: {} }))).items;
  const puts = () => h.net.reached.filter((r) => r.startsWith("PUT "));
  const lists = () =>
    h.net.reached.filter((r) => r === "GET /api/v1/reading/positions");
  const removeFile = (fileId: string) =>
    ok(h.admin.api.files[":fileId"].$delete({ param: { fileId } }));
  return { ...h, files, put, onServer, puts, lists, removeFile };
}
const isPositions = (request: Request) =>
  new URL(request.url).pathname.startsWith("/api/v1/reading/positions");

test("sends a position saved here once, and opens at it", async () => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.25 }, 1000);
  expect(await syncPositions(h.db, h.server)).toBe("synced");
  expect(await h.onServer()).toEqual([
    {
      fileId: h.files.dune,
      bookId: h.books.dune,
      locator: "a",
      fraction: 0.25,
      reachedAt: 1000,
    },
  ]);
  expect(positionToOpen(h.db, h.files.dune)).toEqual({
    locator: "a",
    fraction: 0.25,
    reachedAt: 1000,
  });
  await syncPositions(h.db, h.server);
  expect(h.puts()).toHaveLength(1);
});

test("sends only the newest of several saves", async () => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  savePosition(h.db, h.files.dune, { locator: "b", fraction: 0.2 }, 2000);
  await syncPositions(h.db, h.server);
  expect(h.puts()).toEqual([`PUT /api/v1/reading/positions/${h.files.dune}`]);
  expect((await h.onServer())[0]).toMatchObject({
    locator: "b",
    reachedAt: 2000,
  });
});

test("keeps the newer of the position here and the one on the server", async () => {
  const h = await setup();
  await h.put(h.files.dune, "there", 0.5, 5000);
  await h.put(h.files.momo, "there", 0.5, 2000);
  savePosition(h.db, h.files.dune, { locator: "here", fraction: 0.4 }, 4000);
  savePosition(h.db, h.files.momo, { locator: "here", fraction: 0.6 }, 3000);
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, h.files.dune)).toEqual({
    locator: "there",
    fraction: 0.5,
    reachedAt: 5000,
  });
  expect(positionToOpen(h.db, h.files.momo)).toEqual({
    locator: "here",
    fraction: 0.6,
    reachedAt: 3000,
  });
  expect(h.puts()).toEqual([`PUT /api/v1/reading/positions/${h.files.momo}`]);
});

test("drops a position the server refuses, leaving the queue alone", async () => {
  const h = await setup();
  savePosition(h.db, h.files.momo, { locator: "a", fraction: 0.1 }, 1000);
  await h.removeFile(h.files.momo);
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  h.net.fault = (request) =>
    request.method === "PUT" && request.url.endsWith(h.files.dune)
      ? 400
      : undefined;
  expect(await syncPositions(h.db, h.server)).toBe("synced");
  expect(positionToOpen(h.db, h.files.momo)).toBeNull();
  expect(positionToOpen(h.db, h.files.dune)).toBeNull();
  expect(waitingCount(h.db)).toBe(0);
  expect(listRefused(h.db)).toEqual([]);
});

test("keeps positions on the device when the server has none", async () => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  h.net.fault = (request) => (isPositions(request) ? 404 : undefined);
  expect(await syncPositions(h.db, h.server)).toBe("unsupported");
  expect(positionToOpen(h.db, h.files.dune)).toEqual({
    locator: "a",
    fraction: 0.1,
    reachedAt: 1000,
  });
  h.net.fault = () => undefined;
  expect(await syncPositions(h.db, h.server)).toBe("synced");
  expect(await h.onServer()).toHaveLength(1);
});

test("keeps what it has when the server cannot be reached or fails", async () => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  h.net.fault = () => "fail";
  expect(await syncPositions(h.db, h.server)).toBe("stopped");
  h.net.fault = (request) => (request.method === "PUT" ? 503 : undefined);
  expect(await syncPositions(h.db, h.server)).toBe("stopped");
  expect(positionToOpen(h.db, h.files.dune)).not.toBeNull();
  h.net.fault = () => undefined;
  await syncPositions(h.db, h.server);
  expect(await h.onServer()).toHaveLength(1);
});

test("never overwrites a save made while the last one was on its way", async () => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  h.net.fault = (request) => {
    if (request.method === "PUT") {
      savePosition(h.db, h.files.dune, { locator: "b", fraction: 0.2 }, 2000);
    }
    return undefined;
  };
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, h.files.dune)).toEqual({
    locator: "b",
    fraction: 0.2,
    reachedAt: 2000,
  });
  h.net.fault = () => undefined;
  await syncPositions(h.db, h.server);
  expect((await h.onServer())[0]).toMatchObject({
    locator: "b",
    reachedAt: 2000,
  });
});

test("forgets a position the server dropped with its file", async () => {
  const h = await setup();
  await h.put(h.files.momo, "there", 0.5, 1000);
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, h.files.momo)).not.toBeNull();
  await h.removeFile(h.files.momo);
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, h.files.momo)).toBeNull();
});

test("keeps a position the list did not show when it came in several pages", async () => {
  const h = await setup();
  await h.put(h.files.dune, "a", 0.1, 1000);
  await h.put(h.files.momo, "b", 0.2, 2000);
  const unlisted = {
    fileId: "unlisted",
    locator: "x",
    fraction: 0.3,
    reachedAt: 500,
    sent: true,
  };
  h.db.insert(readingPosition).values(unlisted).run();
  await syncPositions(h.db, h.server, 1);
  expect(positionToOpen(h.db, "unlisted")).not.toBeNull();
  await syncPositions(h.db, h.server, 100);
  expect(positionToOpen(h.db, "unlisted")).toBeNull();
});

test("fetches every page", async () => {
  const h = await setup();
  await h.put(h.files.dune, "a", 0.1, 1000);
  await h.put(h.files.momo, "b", 0.2, 2000);
  await syncPositions(h.db, h.server, 1);
  expect(positionToOpen(h.db, h.files.dune)?.locator).toBe("a");
  expect(positionToOpen(h.db, h.files.momo)?.locator).toBe("b");
  expect(h.lists()).toHaveLength(2);
});

test("calls at the same time share one run", async () => {
  const h = await setup();
  await Promise.all([
    syncPositions(h.db, h.server),
    syncPositions(h.db, h.server),
  ]);
  expect(h.lists()).toHaveLength(1);
});

test("writes nothing once the person signed out", async () => {
  const h = await setup();
  await h.put(h.files.dune, "a", 0.1, 1000);
  h.net.fault = (request) => {
    if (isPositions(request)) wipe(h.db);
    return undefined;
  };
  expect(await syncPositions(h.db, h.server)).toBe("stopped");
  expect(h.db.select().from(readingPosition).all()).toEqual([]);
});

test("survives a new app dropping the copy, and goes with a wipe", () => {
  const db = localCopy();
  savePosition(db, "file-1", { locator: "a", fraction: 0.1 }, 1000);
  db.update(meta)
    .set({ value: "tables of an older app" })
    .where(eq(meta.key, "schema"))
    .run();
  prepareLocalDb(db);
  expect(positionToOpen(db, "file-1")).not.toBeNull();
  wipe(db);
  expect(positionToOpen(db, "file-1")).toBeNull();
});

test("keeps the fraction between 0 and 1", () => {
  const db = localCopy();
  savePosition(db, "file-1", { locator: "a", fraction: 1.0000001 }, 1000);
  savePosition(db, "file-2", { locator: "a", fraction: -0.2 }, 1000);
  expect(positionToOpen(db, "file-1")?.fraction).toBe(1);
  expect(positionToOpen(db, "file-2")?.fraction).toBe(0);
});

test("counts the positions the server does not have yet", async () => {
  const h = await setup();
  expect(unsentPositionCount(h.db)).toBe(0);
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.25 }, 1000);
  savePosition(h.db, h.files.momo, { locator: "b", fraction: 0.5 }, 2000);
  expect(unsentPositionCount(h.db)).toBe(2);
  expect(await syncPositions(h.db, h.server)).toBe("synced");
  expect(unsentPositionCount(h.db)).toBe(0);
});
