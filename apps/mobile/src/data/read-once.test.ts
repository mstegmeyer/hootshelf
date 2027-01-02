import { expect, test, vi } from "vitest";
import { readOnce } from "./read-once.ts";
import type { LocalDb } from "./schema.ts";
import { dataChanged } from "./version.ts";

const db = {} as LocalDb;

test("the same question is answered once until the copy changes", () => {
  const read = vi.fn((_db: LocalDb, id: string) => ({ id }));
  const once = readOnce(read);
  const answer = once(db, "a");
  expect(once(db, "a")).toBe(answer);
  expect(read).toHaveBeenCalledTimes(1);

  dataChanged();
  expect(once(db, "a")).toEqual(answer);
  expect(read).toHaveBeenCalledTimes(2);
});

test("another question or another copy is asked anew", () => {
  const read = vi.fn((_db: LocalDb, id: string) => id);
  const once = readOnce(read);
  expect([once(db, "a"), once(db, "b"), once(db, "a")]).toEqual([
    "a",
    "b",
    "a",
  ]);
  once({} as LocalDb, "a");
  expect(read).toHaveBeenCalledTimes(4);
});
