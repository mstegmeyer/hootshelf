import { expect, test } from "vitest";
import { hasHousehold, rememberHousehold } from "./household.ts";
import { member } from "./schema.ts";
import { wipe } from "./sync.ts";
import { localCopy } from "./test/fixture.ts";

const addMembers = (db: ReturnType<typeof localCopy>, ...ids: string[]) =>
  db
    .insert(member)
    .values(ids.map((id) => ({ id, name: id })))
    .run();

test("an empty database does not know", () => {
  expect(hasHousehold(localCopy())).toBe(null);
});

test("members decide once they have arrived", () => {
  const db = localCopy();
  addMembers(db, "a");
  expect(hasHousehold(db)).toBe(false);
  addMembers(db, "b");
  expect(hasHousehold(db)).toBe(true);
});

test("a fresh start reads the remembered value until members arrive", () => {
  const db = localCopy();
  rememberHousehold(db, true);
  expect(hasHousehold(db)).toBe(true);
  rememberHousehold(db, false);
  expect(hasHousehold(db)).toBe(false);
});

test("the members win over a stale remembered value", () => {
  const db = localCopy();
  rememberHousehold(db, true);
  addMembers(db, "a");
  expect(hasHousehold(db)).toBe(false);
});

test("signing out forgets it", () => {
  const db = localCopy();
  rememberHousehold(db, true);
  wipe(db);
  expect(hasHousehold(db)).toBe(null);
});
