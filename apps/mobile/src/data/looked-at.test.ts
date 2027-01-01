import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { beforeAll, expect, test, vi } from "vitest";
import { listLibrary } from "./library.ts";
import {
  lookedAt,
  lookedAtIds,
  noteLookedAt,
  subscribeLookedAt,
} from "./looked-at.ts";
import { book, type LocalDb } from "./schema.ts";
import { wipe } from "./sync.ts";
import {
  buildLibrary,
  type Library,
  localCopy,
  pullInto,
} from "./test/fixture.ts";
import { dataChanged, getVersion } from "./version.ts";

let db: LocalDb;
let library: Library;
let ids: string[];

beforeAll(async () => {
  library = await buildLibrary(createTestApp());
  db = localCopy();
  await pullInto(db, library.admin.api);
  ids = listLibrary(db, library.admin.id).items.map((item) => item.id);
});

const shown = () => lookedAt(db, library.admin.id).map((item) => item.id);

// A change of the copy makes every mounted screen read it again.
test("noting one tells only who shows them", () => {
  const [a = "", b = ""] = ids;
  noteLookedAt(db, a);
  const heard = vi.fn();
  const unsubscribe = subscribeLookedAt(heard);
  const before = getVersion();

  noteLookedAt(db, b);
  noteLookedAt(db, b);
  unsubscribe();
  noteLookedAt(db, a);

  expect(heard).toHaveBeenCalledTimes(1);
  expect(getVersion()).toBe(before);
  expect(JSON.parse(lookedAtIds(db)).slice(0, 2)).toEqual([a, b]);
});

test("the last three looked at, the latest first, without deleted ones", () => {
  const [a = "", b = "", c = "", d = ""] = ids;
  for (const id of [a, b, a, c, d]) noteLookedAt(db, id);
  expect(shown()).toEqual([d, c, a]);

  db.delete(book).where(eq(book.id, c)).run();
  dataChanged();
  expect(shown()).toEqual([d, a, b]);

  wipe(db);
  dataChanged();
  expect(shown()).toEqual([]);
});
