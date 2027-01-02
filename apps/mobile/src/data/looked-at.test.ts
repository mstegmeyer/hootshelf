import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { beforeAll, expect, test } from "vitest";
import { listLibrary } from "./library.ts";
import { lookedAt, noteLookedAt } from "./looked-at.ts";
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

test("the last three looked at, the latest first, without deleted ones", () => {
  const [a = "", b = "", c = "", d = ""] = ids;
  for (const id of [a, b, a, c, d]) noteLookedAt(db, id);
  expect(shown()).toEqual([d, c, a]);

  const before = getVersion();
  noteLookedAt(db, d);
  expect(getVersion()).toBe(before);

  db.delete(book).where(eq(book.id, c)).run();
  dataChanged();
  expect(shown()).toEqual([d, a, b]);

  wipe(db);
  dataChanged();
  expect(shown()).toEqual([]);
});
