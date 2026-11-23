import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { listContacts } from "./contacts.ts";
import { buildLibrary, localCopy, ok, pullInto } from "./test/fixture.ts";

test("the people equal GET /contacts, with counts of active loans", async () => {
  const library = await buildLibrary(createTestApp());
  const { api } = library.admin;
  // Names that differ only in case sort by id; one person has no loans.
  await ok(api.contacts.$post({ json: { name: "alice" } }));
  await ok(api.contacts.$post({ json: { name: "Alice" } }));
  await ok(api.contacts.$post({ json: { name: "Zoe" } }));
  const db = localCopy();
  await pullInto(db, api);

  const remote = await ok(api.contacts.$get());
  expect(listContacts(db)).toEqual(remote.items);
  // Accented names sort among their base letters, not after Z.
  expect(
    listContacts(db)
      .map((c) => c.name)
      .slice(2, -2),
  ).toEqual(["Élodie", "Lena", "Marta", "Ömer", "Øystein", "Tom"]);

  const byName = new Map(listContacts(db).map((c) => [c.name, c]));
  expect(byName.get("Lena")).toMatchObject({ lent: 2, borrowed: 0 });
  expect(byName.get("Tom")).toMatchObject({ lent: 0, borrowed: 0 });
  expect(byName.get("Marta")).toMatchObject({ lent: 0, borrowed: 1 });
  expect(byName.get("Zoe")).toMatchObject({ lent: 0, borrowed: 0 });
});
