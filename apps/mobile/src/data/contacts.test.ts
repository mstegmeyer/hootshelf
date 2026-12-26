import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { listContacts } from "./contacts.ts";
import { buildLibrary, localCopy, ok, pullInto } from "./test/fixture.ts";

test("the people equal GET /contacts, with counts of active loans", async () => {
  const server = createTestApp();
  const library = await buildLibrary(server);
  const { api } = library.admin;
  // Names that differ only in case, which the API refuses but older
  // libraries may hold, sort by id.
  server.db.$client.exec(
    "insert into contact (id, name) values ('c-2', 'alice'), ('c-1', 'Alice')",
  );
  const db = localCopy();
  await pullInto(db, api);

  const remote = await ok(api.contacts.$get());
  expect(listContacts(db)).toEqual(remote.items);
  // Accented names sort among their base letters, not after Z.
  expect(
    listContacts(db)
      .map((c) => c.name)
      .slice(2, -1),
  ).toEqual(["Élodie", "Lena", "Marta", "Ömer", "Øystein", "Tom"]);

  const byName = new Map(listContacts(db).map((c) => [c.name, c]));
  expect(byName.get("Lena")).toMatchObject({ lent: 2, borrowed: 0 });
  expect(byName.get("Lena")?.lastLoanOn).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(byName.get("Tom")).toMatchObject({ lent: 0, borrowed: 0 });
  expect(byName.get("Marta")).toMatchObject({ lent: 0, borrowed: 1 });
  // One person has no loans.
  expect(byName.get("zoë")).toMatchObject({
    lent: 0,
    borrowed: 0,
    lastLoanOn: null,
  });
});
