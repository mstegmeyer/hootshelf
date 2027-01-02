import { beforeEach, expect, test, vi } from "vitest";

const resets = vi.hoisted(() => [] as (() => void)[]);
vi.mock("../session/session.ts", () => ({
  onSessionReset: (listener: () => void) => {
    resets.push(listener);
  },
}));

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-sqlite/kv-store", () => ({
  default: {
    getItemSync: (key: string) => stored.get(key) ?? null,
    setItemSync: (key: string, value: string) => stored.set(key, value),
    removeItemSync: (key: string) => stored.delete(key),
  },
}));

const start = async () => {
  vi.resetModules();
  resets.length = 0;
  return import("./latest-places.ts");
};

beforeEach(() => stored.clear());

test("the three latest places stay from one start to the next", async () => {
  const first = await start();
  for (const id of ["a", "b", "c", "d"]) first.rememberPlace(id);
  first.rememberPlace(null);
  const again = await start();
  expect(again.latestPlaceIds()).toEqual(["d", "c", "b"]);
});

test("signing out forgets them", async () => {
  const places = await start();
  places.rememberPlace("a");
  for (const reset of resets) reset();
  expect(places.latestPlaceIds()).toEqual([]);
});
