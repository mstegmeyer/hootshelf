import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { listSeries } from "./series.ts";
import { buildLibrary, localCopy, ok, pullInto } from "./test/fixture.ts";

test("the series equal GET /series, with and without books", async () => {
  const library = await buildLibrary(createTestApp());
  const { api } = library.admin;
  const db = localCopy();
  await pullInto(db, api);

  const remote = await ok(api.series.$get());
  expect(listSeries(db)).toEqual(remote.items);
  expect(listSeries(db).map((s) => [s.name, s.bookCount])).toEqual([
    ["Ärger im Paradies", 2],
    ["Dune", 5],
    ["Empty", 0],
    ["Zebras", 1],
  ]);
});
