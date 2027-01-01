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

/** The module as the next start of the app would have it. */
const start = async () => {
  vi.resetModules();
  resets.length = 0;
  return import("./library-view.ts");
};

beforeEach(() => stored.clear());

test("the library shows covers until somebody chooses shelves", async () => {
  const view = await start();
  expect(view.libraryView()).toBe("covers");
  view.setLibraryView("shelves");
  expect(view.libraryView()).toBe("shelves");
  expect((await start()).libraryView()).toBe("shelves");
});

test("covers that a link led to are not remembered, unless they are chosen", async () => {
  const view = await start();
  view.setLibraryView("shelves");
  view.showCovers();
  expect(view.libraryView()).toBe("covers");
  expect((await start()).libraryView()).toBe("shelves");

  view.setLibraryView("covers");
  expect((await start()).libraryView()).toBe("covers");
});

test("a folded room stays folded until it is pressed again", async () => {
  const view = await start();
  view.toggleRoom("living");
  view.toggleRoom("study");
  expect([...view.foldedRooms()]).toEqual(["living", "study"]);

  const next = await start();
  next.toggleRoom("living");
  expect([...next.foldedRooms()]).toEqual(["study"]);
  expect([...(await start()).foldedRooms()]).toEqual(["study"]);
});

test("the folded rooms are another set only after a change", async () => {
  const view = await start();
  const before = view.foldedRooms();
  expect(view.foldedRooms()).toBe(before);
  view.toggleRoom("living");
  expect(view.foldedRooms()).not.toBe(before);
});

test("a change tells the listeners, one that changes nothing does not", async () => {
  const view = await start();
  let heard = 0;
  const unsubscribe = view.subscribeLibraryView(() => heard++);
  view.setLibraryView("covers");
  expect(heard).toBe(0);
  view.setLibraryView("shelves");
  view.toggleRoom("living");
  expect(heard).toBe(2);
  unsubscribe();
  view.setLibraryView("covers");
  expect(heard).toBe(2);
});

test("whoever signs in next starts anew", async () => {
  const view = await start();
  view.setLibraryView("shelves");
  view.toggleRoom("living");
  for (const reset of resets) reset();
  expect(view.libraryView()).toBe("covers");
  expect([...view.foldedRooms()]).toEqual([]);
  expect(stored.size).toBe(0);
});
