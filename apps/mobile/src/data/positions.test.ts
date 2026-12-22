import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import {
  positionToOpen,
  savePosition,
  syncPositions,
  unsentPositionCount,
} from "./positions.ts";
import { listRefused, waitingCount } from "./queue-list.ts";
import { meta, prepareLocalDb, readingPosition } from "./schema.ts";
import { wipe } from "./sync.ts";
import {
  addPdf,
  localCopy,
  ok,
  pullInto,
  queueHousehold,
} from "./test/fixture.ts";
import { getVersion } from "./version.ts";

async function setup() {
  const app = createTestApp();
  const h = await queueHousehold(app);
  const files = {
    dune: await addPdf(h.admin.api, h.books.dune),
    momo: await addPdf(h.admin.api, h.books.momo),
  };
  await pullInto(h.db, h.admin.api);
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
  /** Deletes the file on the server, and pulls the copy as a sync would. */
  const removeFile = async (fileId: string) => {
    await ok(
      h.admin.api.files[":fileId"].$delete({ param: { fileId }, query: {} }),
    );
    await pullInto(h.db, h.admin.api);
  };
  /** Starts the server again on the same data. */
  const restart = () => {
    app.app = createTestApp({}, { dataDir: app.paths.dataDir }).app;
  };
  /** Backs up the server's places; what it returns puts them back and starts the server again. */
  const backUp = () => {
    const { $client } = app.db;
    $client.exec(`
      create table saved_position as select * from reading_position;
      create table saved_meta as select * from meta;
    `);
    return () => {
      $client.exec(`
        delete from reading_position;
        insert into reading_position select * from saved_position;
        delete from meta;
        insert into meta select * from saved_meta;
      `);
      restart();
    };
  };
  /** The `since` of every list request. */
  const sinces: (string | null)[] = [];
  h.net.fault = (request) => {
    if (request.method === "GET" && isPositions(request)) {
      sinces.push(new URL(request.url).searchParams.get("since"));
    }
    return undefined;
  };
  return {
    ...h,
    files,
    put,
    onServer,
    puts,
    lists,
    removeFile,
    restart,
    backUp,
    sinces,
  };
}
const hour = 3_600_000;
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
      revision: 1,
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

test("drops a position whose file is gone, leaving the queue alone", async () => {
  const h = await setup();
  savePosition(h.db, h.files.momo, { locator: "a", fraction: 0.1 }, 1000);
  await h.removeFile(h.files.momo);
  expect(await syncPositions(h.db, h.server)).toBe("synced");
  expect(positionToOpen(h.db, h.files.momo)).toBeNull();
  expect(unsentPositionCount(h.db)).toBe(0);
  expect(waitingCount(h.db)).toBe(0);
  expect(listRefused(h.db)).toEqual([]);
});

test("keeps a position the server refuses for any other reason", async () => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  savePosition(h.db, h.files.momo, { locator: "b", fraction: 0.2 }, 1000);
  h.net.fault = (request) => {
    if (request.method !== "PUT") return undefined;
    if (request.url.endsWith(h.files.dune)) return 400;
    if (request.url.endsWith(h.files.momo)) return 403;
    return undefined;
  };
  expect(await syncPositions(h.db, h.server)).toBe("synced");
  expect(positionToOpen(h.db, h.files.dune)?.locator).toBe("a");
  expect(positionToOpen(h.db, h.files.momo)?.locator).toBe("b");
  expect(unsentPositionCount(h.db)).toBe(2);
  h.net.fault = () => undefined;
  await syncPositions(h.db, h.server);
  expect(unsentPositionCount(h.db)).toBe(0);
  expect(await h.onServer()).toHaveLength(2);
});

test("keeps a position when something other than the server answers 404", async () => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  // The test's answers carry a code of their own, not `not_found`.
  h.net.fault = (request) => (request.method === "PUT" ? 404 : undefined);
  expect(await syncPositions(h.db, h.server)).toBe("synced");
  expect(unsentPositionCount(h.db)).toBe(1);
});

test.each([
  ["has none", () => 404],
  [
    "does not tell its start yet",
    () => Response.json({ items: [], nextCursor: null, serverTime: 0 }),
  ],
])("keeps positions on the device when the server %s", async (_, answer) => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  h.net.fault = (request) => (isPositions(request) ? answer() : undefined);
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

test("forgets the position of a dropped file however many pages the list has", async () => {
  const h = await setup();
  await h.put(h.files.dune, "a", 0.1, 1000);
  await h.put(h.files.momo, "b", 0.2, 2000);
  await syncPositions(h.db, h.server, { pageSize: 1 });
  expect(positionToOpen(h.db, h.files.momo)).not.toBeNull();
  await h.removeFile(h.files.momo);
  await syncPositions(h.db, h.server, { pageSize: 1 });
  expect(positionToOpen(h.db, h.files.momo)).toBeNull();
  expect(positionToOpen(h.db, h.files.dune)).not.toBeNull();
});

test("keeps the positions of files it has not pulled yet", async () => {
  const h = await setup();
  const hobbit = await addPdf(h.admin.api, h.books.hobbit);
  await h.put(hobbit, "a", 0.1, 1000);
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, hobbit)).not.toBeNull();
  // Forgotten by a run before the copy has the file, then fetched again.
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, hobbit)).not.toBeNull();
});

test("fetches every page", async () => {
  const h = await setup();
  await h.put(h.files.dune, "a", 0.1, 1000);
  await h.put(h.files.momo, "b", 0.2, 2000);
  await syncPositions(h.db, h.server, { pageSize: 1 });
  expect(positionToOpen(h.db, h.files.dune)?.locator).toBe("a");
  expect(positionToOpen(h.db, h.files.momo)?.locator).toBe("b");
  expect(h.lists()).toHaveLength(2);
});

test("asks only for what changed since the last run", async () => {
  const h = await setup();
  await h.put(h.files.dune, "a", 0.1, 1000);
  await syncPositions(h.db, h.server);
  await h.put(h.files.momo, "b", 0.2, 2000);
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, h.files.momo)?.locator).toBe("b");
  await syncPositions(h.db, h.server);
  expect(h.sinces).toEqual(["0", "1", "2"]);
});

test("gets back in step after the server was restored from a backup", async () => {
  const h = await setup();
  await h.put(h.files.dune, "backed up", 0.1, 1000);
  await h.put(h.files.momo, "backed up", 0.1, 1000);
  await syncPositions(h.db, h.server);
  const restore = h.backUp();
  savePosition(h.db, h.files.momo, { locator: "here", fraction: 0.2 }, 2000);
  await syncPositions(h.db, h.server);
  await h.put(h.files.dune, "lost", 0.3, 3000);
  await syncPositions(h.db, h.server);

  restore();
  await h.put(h.files.dune, "after", 0.4, 4000);
  // Another person's saves take the revisions past the last one seen here.
  for (const reachedAt of [1000, 2000]) {
    await ok(
      h.member.api.reading.positions[":fileId"].$put({
        param: { fileId: h.files.dune },
        json: { locator: "theirs", fraction: 0.1, reachedAt },
      }),
    );
  }
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, h.files.dune)?.locator).toBe("after");
  expect(await h.onServer()).toMatchObject([
    { fileId: h.files.dune, locator: "after", reachedAt: 4000 },
    { fileId: h.files.momo, locator: "here", reachedAt: 2000 },
  ]);

  h.sinces.length = 0;
  await syncPositions(h.db, h.server);
  await h.put(h.files.dune, "later", 0.5, 5000);
  await syncPositions(h.db, h.server);
  expect(h.sinces).not.toContain("0");
  expect(positionToOpen(h.db, h.files.dune)?.locator).toBe("later");
});

test("sends a place again that is missing in the backup, with the time it was reached", async () => {
  const h = await setup();
  const restore = h.backUp();
  const fastClock = { now: () => Date.now() + hour };
  savePosition(
    h.db,
    h.files.dune,
    { locator: "here", fraction: 0.2 },
    Date.now() + hour - 60_000,
  );
  await syncPositions(h.db, h.server, fastClock);
  const sent = await h.onServer();
  expect(sent).toHaveLength(1);

  restore();
  expect(await h.onServer()).toEqual([]);
  await syncPositions(h.db, h.server, fastClock);
  expect(await h.onServer()).toEqual(sent);
  expect(unsentPositionCount(h.db)).toBe(0);
});

test("starts over after a restore between two pages", async () => {
  const h = await setup();
  const restore = h.backUp();
  await h.put(h.files.dune, "before", 0.1, 1000);
  await h.put(h.files.momo, "lost", 0.2, 2000);
  h.net.fault = async (request) => {
    if (!new URL(request.url).searchParams.has("cursor")) return undefined;
    h.net.fault = () => undefined;
    restore();
    await h.put(h.files.momo, "after", 0.3, 3000);
    return undefined;
  };
  await syncPositions(h.db, h.server, { pageSize: 1 });
  await syncPositions(h.db, h.server);
  expect(positionToOpen(h.db, h.files.momo)?.locator).toBe("after");
  expect(await h.onServer()).toMatchObject([
    { fileId: h.files.momo, locator: "after" },
    { fileId: h.files.dune, locator: "before" },
  ]);
});

test("lists everything once after a mere restart, and sends nothing", async () => {
  const h = await setup();
  await h.put(h.files.dune, "there", 0.1, 1000);
  savePosition(h.db, h.files.momo, { locator: "here", fraction: 0.2 }, 2000);
  await syncPositions(h.db, h.server);
  h.restart();
  await syncPositions(h.db, h.server);
  await syncPositions(h.db, h.server);
  expect(h.sinces).toEqual(["0", "1", "0", "2"]);
  expect(h.puts()).toHaveLength(1);
});

test("tells no subscribers when nothing changed", async () => {
  const h = await setup();
  await h.put(h.files.dune, "a", 0.1, 1000);
  await syncPositions(h.db, h.server);
  const before = getVersion();
  // From the start again, so that the same position comes back.
  h.db.delete(meta).where(eq(meta.key, "positionRevision")).run();
  await syncPositions(h.db, h.server);
  expect(h.sinces).toEqual(["0", "0"]);
  expect(getVersion()).toBe(before);
});

test("a call during a run gets one further run, which all such calls share", async () => {
  const h = await setup();
  const first = syncPositions(h.db, h.server);
  const further = [
    syncPositions(h.db, h.server),
    syncPositions(h.db, h.server),
  ];
  expect(further[0]).toBe(further[1]);
  await Promise.all([first, ...further]);
  expect(h.lists()).toHaveLength(2);
});

test("sends a save made while a run sends, in the further run", async () => {
  const h = await setup();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, 1000);
  let further: Promise<unknown> | undefined;
  h.net.fault = (request) => {
    if (request.method === "PUT" && !further) {
      savePosition(h.db, h.files.momo, { locator: "b", fraction: 0.2 }, 2000);
      further = syncPositions(h.db, h.server);
    }
    return undefined;
  };
  await syncPositions(h.db, h.server);
  await further;
  expect(unsentPositionCount(h.db)).toBe(0);
  expect(await h.onServer()).toHaveLength(2);
});

test("keeps a newer save of a device whose clock is slow", async () => {
  const h = await setup();
  const now = Date.now();
  await h.put(h.files.dune, "there", 0.5, now - hour / 2);
  // Read here just now, on a clock an hour behind.
  savePosition(
    h.db,
    h.files.dune,
    { locator: "here", fraction: 0.6 },
    now - hour,
  );
  await syncPositions(h.db, h.server, { now: () => Date.now() - hour });
  expect(positionToOpen(h.db, h.files.dune)?.locator).toBe("here");
  const [stored] = await h.onServer();
  expect(stored).toMatchObject({ locator: "here" });
  // Less the time the list's answer was on its way.
  expect(stored?.reachedAt).toBeGreaterThanOrEqual(now - 1000);
});

test("lets a newer position elsewhere win over a device whose clock is fast", async () => {
  const h = await setup();
  const now = Date.now();
  // Read here offline ten minutes ago, on a clock an hour ahead.
  savePosition(
    h.db,
    h.files.dune,
    { locator: "here", fraction: 0.4 },
    now + hour - 10 * 60_000,
  );
  await h.put(h.files.dune, "there", 0.5, now - 5 * 60_000);
  await syncPositions(h.db, h.server, { now: () => Date.now() + hour });
  expect(positionToOpen(h.db, h.files.dune)?.locator).toBe("there");
  expect(h.puts()).toEqual([]);
  expect((await h.onServer())[0]?.locator).toBe("there");
});

test("sends a save in the server's time when this device's clock is off", async () => {
  const h = await setup();
  const now = Date.now();
  savePosition(h.db, h.files.dune, { locator: "a", fraction: 0.1 }, now + hour);
  await syncPositions(h.db, h.server, { now: () => Date.now() + hour });
  const [stored] = await h.onServer();
  expect(stored?.reachedAt).toBeGreaterThanOrEqual(now - 1000);
  expect(stored?.reachedAt).toBeLessThanOrEqual(Date.now());
  expect(positionToOpen(h.db, h.files.dune)?.reachedAt).toBe(stored?.reachedAt);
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

test("survives a new app changing the copy, and goes with a wipe", () => {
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
