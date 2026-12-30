import { drizzle } from "drizzle-orm/better-sqlite3";
import { expect, test, vi } from "vitest";
import { positionToOpen, savePosition } from "./positions.ts";
import {
  isNewDatabase,
  type LocalDb,
  meta,
  prepareLocalDb,
  readingPosition,
} from "./schema.ts";
import {
  copyOwnerIn,
  createSessionStore,
  parseSession,
  readCopyOwner,
  type Session,
  writeCopyOwner,
} from "./session-store.ts";
import { wipe } from "./sync.ts";
import { localCopy } from "./test/fixture.ts";
import { subscribe } from "./version.ts";

type User = { id: string; name: string };
const anna = { id: "anna", name: "Anna" };
const ben = { id: "ben", name: "Ben" };
const server = "https://books.example";

function setup(
  stored: Session<User>,
  db = localCopy(),
  read = () => JSON.stringify(stored),
) {
  const steps: string[] = [];
  const saved: Session<User>[] = [];
  const store = createSessionStore<User>({
    read,
    save: (next) => saved.push(next),
    emptyCopy: () => {
      steps.push("empty");
      wipe(db);
    },
    owner: copyOwnerIn(db),
  });
  return { db, steps, saved, store };
}

/**
 * Stands in for the audiobook player: while open it saves its place on
 * every change of the data, as closing it on a change does.
 */
function openPlayer(
  h: ReturnType<typeof setup>,
  fileId: string,
  locator: string,
) {
  let open = true;
  const stop = subscribe(() => {
    if (!open) return;
    savePosition(h.db, fileId, { locator, fraction: 0.5 });
  });
  h.store.onReset(() => {
    h.steps.push("player closed");
    open = false;
    stop();
  });
}

test("a sign-in as someone else after an expired session keeps none of the person's places", () => {
  const h = setup({ server, token: null, user: anna });
  savePosition(h.db, "file-1", { locator: "anna's page", fraction: 0.25 });
  openPlayer(h, "file-2", "anna's minute");

  h.store.signedIn(server, "token-ben", ben);

  expect(h.steps).toEqual(["player closed", "empty"]);
  expect(h.db.select().from(readingPosition).all()).toEqual([]);
  expect(positionToOpen(h.db, "file-2")).toBeNull();
  expect(h.store.get()).toEqual({ server, token: "token-ben", user: ben });
});

test("a sign-in on another server empties the copy too", () => {
  const h = setup({ server, token: null, user: anna });
  savePosition(h.db, "file-1", { locator: "a", fraction: 0.25 });
  const reset = vi.fn();
  h.store.onReset(reset);
  h.store.signedIn("https://other.example", "token", anna);
  expect(reset).toHaveBeenCalledOnce();
  expect(h.db.select().from(readingPosition).all()).toEqual([]);
});

test("the same person signing in again keeps the copy and the player", () => {
  const h = setup({ server, token: null, user: anna });
  savePosition(h.db, "file-1", { locator: "a", fraction: 0.25 });
  const reset = vi.fn();
  h.store.onReset(reset);
  h.store.signedIn(server, "token-2", anna);
  expect(reset).not.toHaveBeenCalled();
  expect(h.steps).toEqual([]);
  expect(positionToOpen(h.db, "file-1")?.locator).toBe("a");
});

test("a first sign-in empties nothing", () => {
  const h = setup({ server: null, token: null, user: null });
  h.store.signedIn(server, "token", anna);
  expect(h.steps).toEqual([]);
  expect(h.saved).toEqual([{ server, token: "token", user: anna }]);
});

test("signing out lets go of everything before the copy is emptied, and keeps the server", () => {
  const h = setup({ server, token: "token", user: anna });
  openPlayer(h, "file-2", "anna's minute");
  const listener = vi.fn();
  h.store.subscribe(listener);
  h.store.signOut();
  expect(h.steps).toEqual(["player closed", "empty"]);
  expect(h.db.select().from(readingPosition).all()).toEqual([]);
  expect(h.store.get()).toEqual({ server, token: null, user: null });
  expect(listener).toHaveBeenCalledOnce();
});

test("an expired session keeps the person and the copy", () => {
  const h = setup({ server, token: "token", user: anna });
  h.store.expired();
  expect(h.store.get()).toEqual({ server, token: null, user: anna });
  expect(h.steps).toEqual([]);
});

test("a new address of the same server keeps the session", () => {
  const h = setup({ server, token: "token", user: anna });
  h.store.changeServer("https://new.example");
  expect(h.store.get()).toEqual({
    server: "https://new.example",
    token: "token",
    user: anna,
  });
  expect(h.steps).toEqual([]);
});

test("a session that cannot be read while the iPhone is locked follows once it can, with the copy kept", () => {
  const stored = { server, token: "token", user: anna };
  const db = localCopy();
  savePosition(db, "file-1", { locator: "a", fraction: 0.25 });
  let locked = true;
  const h = setup(stored, db, () => {
    if (locked) throw new Error("User interaction is not allowed.");
    return JSON.stringify(stored);
  });
  const listener = vi.fn();
  h.store.subscribe(listener);
  h.store.load();
  expect(h.store.get()).toEqual({ server: null, token: null, user: null });
  expect(listener).not.toHaveBeenCalled();

  locked = false;
  h.store.load();
  expect(h.store.get()).toEqual(stored);
  expect(listener).toHaveBeenCalledOnce();
  expect(readCopyOwner(db)).toEqual({ server, userId: anna.id });
  expect(h.steps).toEqual([]);
  expect(h.saved).toEqual([]);
  expect(positionToOpen(db, "file-1")?.locator).toBe("a");
});

test("a session that was read is not read again", () => {
  const stored = { server, token: "token", user: anna };
  const read = vi.fn(() => JSON.stringify(stored));
  const h = setup(stored, localCopy(), read);
  h.store.expired();
  h.store.load();
  expect(read).toHaveBeenCalledOnce();
  expect(h.store.get()).toEqual({ server, token: null, user: anna });
});

test("reads a stored session", () => {
  const session = { server, token: "token", user: anna };
  expect(parseSession<User>(JSON.stringify(session))).toEqual(session);
  expect(
    parseSession<User>(JSON.stringify({ server, token: null, user: null })),
  ).toEqual({ server, token: null, user: null });
});

test("a stored session that cannot be read counts as none", () => {
  const none = { server: null, token: null, user: null };
  for (const stored of [
    null,
    "",
    "{",
    "null",
    "42",
    '"session"',
    "[]",
    JSON.stringify({ server: 1, token: null, user: null }),
    JSON.stringify({ server, token: {}, user: null }),
    JSON.stringify({ server, token: "token", user: "anna" }),
    JSON.stringify({ server, token: "token", user: { name: "Anna" } }),
  ]) {
    expect(parseSession<User>(stored)).toEqual(none);
  }
});

test("sign-in records the copy's owner in meta, changeServer updates it, and sign-out clears it", () => {
  const h = setup({ server: null, token: null, user: null });
  expect(readCopyOwner(h.db)).toBeNull();

  h.store.signedIn(server, "token", anna);
  expect(readCopyOwner(h.db)).toEqual({ server, userId: anna.id });

  h.store.changeServer("https://new.example");
  expect(readCopyOwner(h.db)).toEqual({
    server: "https://new.example",
    userId: anna.id,
  });

  h.store.signOut();
  expect(readCopyOwner(h.db)).toBeNull();
});

test("signing in as someone else after a backup without the keychain empties the copy", () => {
  const db = localCopy();
  writeCopyOwner(db, { server, userId: anna.id });
  savePosition(db, "file-1", { locator: "anna's page", fraction: 0.25 });

  const h = setup({ server: null, token: null, user: null }, db);
  expect(h.store.replacesCopy(server, ben)).toBe(true);
  expect(h.store.replacesCopy(server, anna)).toBe(false);
  expect(h.store.replacesCopy("https://other.example", anna)).toBe(true);

  h.store.signedIn(server, "token-ben", ben);
  expect(h.steps).toEqual(["empty"]);
  expect(h.db.select().from(readingPosition).all()).toEqual([]);
  expect(readCopyOwner(h.db)).toEqual({ server, userId: ben.id });
});

test("the same person signing in on the same server after a backup without the keychain keeps the copy", () => {
  const db = localCopy();
  writeCopyOwner(db, { server, userId: anna.id });
  savePosition(db, "file-1", { locator: "anna's page", fraction: 0.25 });

  const h = setup({ server: null, token: null, user: null }, db);
  h.store.signedIn(server, "token-anna", anna);
  expect(h.steps).toEqual([]);
  expect(positionToOpen(h.db, "file-1")?.locator).toBe("anna's page");
  expect(readCopyOwner(h.db)).toEqual({ server, userId: anna.id });
});

test("an unreadable owner in meta counts as none", () => {
  const db = localCopy();
  for (const value of [
    "",
    "{",
    "null",
    JSON.stringify({ server: 1, userId: anna.id }),
    JSON.stringify({ server, userId: 1 }),
  ]) {
    db.insert(meta)
      .values({ key: "owner", value })
      .onConflictDoUpdate({ target: meta.key, set: { value } })
      .run();
    expect(readCopyOwner(db)).toBeNull();
  }
});

// iOS keeps the keychain when an app is removed.
test("a database that was just created starts signed out and drops the earlier install's session", () => {
  const db: LocalDb = drizzle(":memory:");
  expect(isNewDatabase(db)).toBe(true);
  prepareLocalDb(db);
  expect(isNewDatabase(db)).toBe(false);

  const read = vi.fn(() =>
    JSON.stringify({ server, token: "token", user: anna }),
  );
  const forgetStored = vi.fn();
  const store = createSessionStore<User>({
    read,
    forgetStored,
    save: () => {},
    emptyCopy: () => {},
    owner: copyOwnerIn(db),
  });
  store.load();

  expect(forgetStored).toHaveBeenCalledOnce();
  expect(read).not.toHaveBeenCalled();
  expect(store.get()).toEqual({ server: null, token: null, user: null });
  expect(readCopyOwner(db)).toBeNull();
});

test("an existing database without an owner stays signed in", () => {
  const stored = { server, token: "token", user: anna };
  const h = setup(stored);
  expect(h.store.get()).toEqual(stored);
  expect(readCopyOwner(h.db)).toEqual({ server, userId: anna.id });
});
