import { toneOf } from "@hootshelf/core";
import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { checkServer, signIn } from "../features/connect/server.ts";
import { getBook } from "./library.ts";
import {
  positionToOpen,
  savePosition,
  syncPositions,
  unsentPositionCount,
} from "./positions.ts";
import { listRefused, waitingCount } from "./queue-list.ts";
import { listWanted } from "./reading.ts";
import { reading } from "./schema.ts";
import { sync, syncState } from "./sync.ts";
import {
  addCover,
  addPdf,
  localCopy,
  ok,
  pullInto,
  type TestServer,
  tablesOf,
} from "./test/fixture.ts";
import { sampleHousehold, samples } from "./test/samples.ts";

// CI sets it to a server of 1.0.0, which every 1.x app has to work with
// ("Older servers" in CLAUDE.md). It must be empty, before its setup.
const olderServer = process.env.OLDER_SERVER;

const address = "http://192.168.1.2:3000";

/** The server at `url`, whatever host a request names. */
function serverAt(url: string): TestServer {
  const request = (input: RequestInfo | URL, init?: RequestInit) => {
    const asked = new Request(input, init);
    const { pathname, search } = new URL(asked.url);
    return fetch(new Request(new URL(pathname + search, url), asked));
  };
  return {
    app: { request },
    setupAdmin: async () => {
      const res = await request(`${address}/api/v1/setup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Admin",
          email: "admin@example.com",
          password: "password123",
        }),
      });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return res.headers.get("set-auth-token") ?? "";
    },
    signIn: async (email, password) => {
      const result = await signIn(address, email, password, request);
      return { token: result.ok ? result.token : null };
    },
  };
}

test("the app connects, sends every kind of change and gets the library back", async () => {
  const server = olderServer ? serverAt(olderServer) : createTestApp();
  expect(
    await checkServer(address, async (input, init) =>
      server.app.request(input, init),
    ),
  ).toMatchObject({ found: true });

  const h = await sampleHousehold(server);
  await addCover(h.admin.api, h.books.dune, "green");
  const { wantPlace, ...knownSince10 } = samples;
  for (const queue of Object.values(knownSince10)) await queue(h);
  if (!olderServer) await wantPlace(h);
  expect(waitingCount(h.db)).toBeGreaterThan(0);

  expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
  // Without it "Not finished yet" asks before a rating or a note is lost.
  expect(syncState(h.db).reopenKeepsReview).toBe(!olderServer);
  expect(listRefused(h.db)).toEqual([]);
  expect(waitingCount(h.db)).toBe(0);
  expect(tablesOf(h.db)).toEqual(await h.serverTables());
  expect(syncState(h.db).wantOrder).toBe(!olderServer);
  expect(syncState(h.db).compareDetails).toBe(!olderServer);

  const param = { id: h.books.dune };
  const { coverUrl } = await ok(h.admin.api.books[":id"].$get({ param }));
  expect(coverUrl).toContain("/cover?v=");
  expect(getBook(h.db, h.books.dune)?.coverUrl).toBe(coverUrl);
  if (olderServer) expect(toneOf(coverUrl)).toBeNull();
  else expect(toneOf(coverUrl)).not.toBeNull();

  const wish = async (title: string) => {
    const json = { title, authors: [], wantToRead: true };
    return (await ok(h.admin.api.books.$post({ json }))).id;
  };
  const first = await wish("Wished first");
  const second = await wish("Wished second");
  if (!olderServer) {
    await ok(
      h.admin.api.reading.books[":bookId"]["want-place"].$put({
        param: { bookId: first },
        json: { before: second },
      }),
    );
  }
  await pullInto(h.db, h.admin.api);
  expect(
    listWanted(h.db, h.admin.id, "wishlist").items.map((i) => i.book.id),
  ).toEqual(olderServer ? [second, first] : [first, second]);
  const placed = h.db
    .select({ wantOrder: reading.wantOrder })
    .from(reading)
    .all()
    .filter(({ wantOrder }) => wantOrder !== null);
  // The sample's book and the one just moved.
  expect(placed).toHaveLength(olderServer ? 0 : 2);

  const file = await addPdf(h.admin.api, h.books.dune);
  await pullInto(h.db, h.admin.api);
  savePosition(h.db, file, { locator: "a", fraction: 0.25 }, 1000);
  expect(await syncPositions(h.db, h.server)).toBe("synced");
  expect(unsentPositionCount(h.db)).toBe(0);

  const otherPhone = localCopy();
  expect(await sync(otherPhone, h.server)).toEqual({ status: "synced" });
  expect(await syncPositions(otherPhone, h.server)).toBe("synced");
  expect(positionToOpen(otherPhone, file)).toMatchObject({ locator: "a" });
});
