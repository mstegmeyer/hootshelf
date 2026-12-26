import { afterEach, expect, test, vi } from "vitest";
import {
  playerSettings,
  savePlayerSettings,
  syncPlayerSettings,
} from "./player-settings.ts";
import { setting } from "./schema.ts";
import { sync, wipe } from "./sync.ts";
import { localCopy, ok } from "./test/fixture.ts";
import { type Household, setup } from "./test/queue-setup.ts";
import { subscribe } from "./version.ts";

const defaults = {
  rate: 1,
  skipBack: 15,
  skipForward: 30,
  rewind: true,
  shake: false,
};

function keep(db: Household["db"], value: string) {
  db.insert(setting)
    .values({ key: "player", value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
}

/** A phone that has synced once, and the same person's settings on the server. */
async function phone() {
  const h = await setup();
  await sync(h.db, h.server);
  const route = h.admin.api.account["player-settings"];
  return {
    ...h,
    exchange: () => syncPlayerSettings(h.db, h.server),
    stored: async () => (await ok(route.$get())).settings,
    changeElsewhere: (json: Parameters<typeof route.$patch>[0]["json"]) =>
      ok(route.$patch({ json })),
  };
}

afterEach(() => void vi.useRealTimers());

test("starts with the defaults", () => {
  expect(playerSettings(localCopy())).toEqual(defaults);
});

test("keeps a change and tells subscribers", () => {
  const db = localCopy();
  const listener = vi.fn();
  const unsubscribe = subscribe(listener);
  savePlayerSettings(db, { rate: 1.5 });
  savePlayerSettings(db, { skipBack: 10 });
  expect(playerSettings(db)).toEqual({ ...defaults, rate: 1.5, skipBack: 10 });
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
});

test("reads the speed kept before the server stored it", () => {
  const db = localCopy();
  const readAfter = (value: string) => {
    keep(db, value);
    return playerSettings(db).rate;
  };
  expect([
    readAfter('{"rate":1.75}'),
    readAfter('{"rate":"fast"}'),
    readAfter("not json"),
    readAfter("null"),
  ]).toEqual([1.75, 1, 1, 1]);
});

test("a change made here is used on another device, and the other way round", async () => {
  const h = await phone();
  savePlayerSettings(h.db, { skipForward: 60 });
  await h.exchange();
  expect((await h.stored()).skipForward?.value).toBe(60);

  await h.changeElsewhere({
    skipForward: { value: 45, changedAt: Date.now() + 1000 },
    rewind: { value: false, changedAt: Date.now() },
  });
  const listener = vi.fn();
  const unsubscribe = subscribe(listener);
  await h.exchange();
  await h.exchange();
  unsubscribe();
  expect(playerSettings(h.db)).toEqual({
    ...defaults,
    skipForward: 45,
    rewind: false,
  });
  expect(listener).toHaveBeenCalledOnce();
});

test("a change made offline waits, and the later one of each setting wins", async () => {
  const h = await phone();
  const now = Date.now();
  h.net.fault = () => "fail";
  savePlayerSettings(h.db, { rate: 1.25, skipBack: 10 });
  await h.exchange();
  expect(playerSettings(h.db)).toMatchObject({ rate: 1.25, skipBack: 10 });

  await h.changeElsewhere({
    rate: { value: 2, changedAt: now - 60_000 },
    skipBack: { value: 45, changedAt: now + 60_000 },
  });
  h.net.fault = () => undefined;
  await h.exchange();
  expect(playerSettings(h.db)).toMatchObject({ rate: 1.25, skipBack: 45 });
  const { rate, skipBack } = await h.stored();
  expect([rate?.value, skipBack?.value]).toEqual([1.25, 45]);
});

test("a change made while the server answers is not lost", async () => {
  const h = await phone();
  h.net.fault = () => {
    h.net.fault = () => undefined;
    savePlayerSettings(h.db, { rate: 1.5 });
    return undefined;
  };
  await h.exchange();
  expect(playerSettings(h.db).rate).toBe(1.5);
  expect((await h.stored()).rate?.value).toBe(1.5);
});

test("sends nothing again that the server has", async () => {
  const h = await phone();
  savePlayerSettings(h.db, { rate: 1.5 });
  await h.exchange();
  h.net.reached.length = 0;
  await h.exchange();
  expect(h.net.reached).toEqual(["GET /api/v1/account/player-settings"]);
});

test("changes are in the server's time, whatever this phone's clock says", async () => {
  const h = await phone();
  await h.exchange();
  const real = Date.now();
  vi.useFakeTimers({ toFake: ["Date"], now: real - 3_600_000 });
  // The server runs in the same process, so its clock is put right by hand.
  const { fetch } = h.server;
  const server = {
    ...h.server,
    fetch: (async (input, init) => {
      const res = await fetch(input, init);
      return Response.json({ ...(await res.json()), serverTime: real });
    }) as typeof globalThis.fetch,
  };
  await syncPlayerSettings(h.db, server);
  savePlayerSettings(h.db, { rate: 1.5 });
  const kept = h.db.select().from(setting).all();
  const row = kept.find(({ key }) => key === "player");
  expect(JSON.parse(row?.value ?? "").settings.rate.changedAt).toBe(real);
});

test("hands in the speed kept before, unless the person has one", async () => {
  const h = await phone();
  keep(h.db, '{"rate":1.75}');
  await h.exchange();
  expect((await h.stored()).rate).toEqual({ value: 1.75, changedAt: 0 });

  await h.changeElsewhere({ rate: { value: 1.25, changedAt: Date.now() } });
  keep(h.db, '{"rate":1.75}');
  await h.exchange();
  expect(playerSettings(h.db).rate).toBe(1.25);
  expect((await h.stored()).rate?.value).toBe(1.25);
});

test("a server that does not store them is not asked, and they work here", async () => {
  const h = await setup();
  let asked = 0;
  const server = {
    ...h.server,
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      if (pathname.endsWith("/player-settings")) asked++;
      const res = await h.server.fetch(request);
      if (!pathname.endsWith("/instance")) return res;
      const body = await res.json();
      delete body.capabilities.playerSettings;
      return Response.json(body);
    }) as typeof fetch,
  };
  await sync(h.db, server);
  savePlayerSettings(h.db, { skipBack: 60 });
  await syncPlayerSettings(h.db, server);
  expect(asked).toBe(0);
  expect(playerSettings(h.db).skipBack).toBe(60);
});

test("signing out empties them, also while the server answers", async () => {
  const h = await phone();
  await h.changeElsewhere({ rate: { value: 2, changedAt: Date.now() } });
  await h.exchange();
  expect(playerSettings(h.db).rate).toBe(2);
  h.net.fault = () => {
    wipe(h.db);
    return undefined;
  };
  await h.exchange();
  expect(h.net.reached.at(-1)).toBe("GET /api/v1/account/player-settings");
  expect(playerSettings(h.db)).toEqual(defaults);
});
