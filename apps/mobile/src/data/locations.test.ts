import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { listLocations } from "./locations.ts";
import { buildLibrary, localCopy, ok, pullInto } from "./test/fixture.ts";

test("the location tree equals GET /locations, counting distinct books", async () => {
  const library = await buildLibrary(createTestApp());
  const { api } = library.admin;
  const { shelf, topBoard, study, attic } = library.locations;
  const place = async (name: string, parentId: string) =>
    (await ok(api.locations.$post({ json: { name, parentId } }))).id;
  const corner = await place("Corner", topBoard);
  const box = await place("Box", attic);

  // Dune has copies in Top board (inside Shelf A) and Study; the extra copies
  // put one book twice in the same place and across a place and its parent.
  const addCopy = (id: string, locationId: string) =>
    ok(
      api.books[":id"].copies.$post({
        param: { id },
        json: { locationId },
      }),
    );
  await addCopy(library.books.dune, topBoard);
  await addCopy(library.books.dune, corner);
  await addCopy(library.books.messiah, topBoard);
  await addCopy(library.books.apples, shelf);
  await addCopy(library.books.hobbit, box);
  const db = localCopy();
  await pullInto(db, api);

  const remote = await ok(api.locations.$get());
  expect(listLocations(db)).toEqual(remote.items);

  const counts = new Map(listLocations(db).map((n) => [n.id, n.bookCount]));
  expect(counts.get(shelf)).toBe(5);
  expect(counts.get(topBoard)).toBe(3);
  expect(counts.get(corner)).toBe(1);
  expect(counts.get(study)).toBe(3);
  expect(counts.get(attic)).toBe(1);
  expect(listLocations(db).map((n) => n.name)).toEqual(
    remote.items.map((n) => n.name),
  );
});
