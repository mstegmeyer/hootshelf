import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
    };
  };
  const create = async (name: string, parentId?: string) =>
    (await call("/locations", "POST", { name, parentId })).body as {
      id: string;
    };
  type Book = { id: string; copies: { id: string }[] };
  const addBook = async (title: string, locationId: string) =>
    (await call("/books", "POST", { title, copy: { locationId } }))
      .body as Book;
  /** Where each of the book's copies stands now. */
  const placesOf = async (book: Book) =>
    (await call(`/books/${book.id}`)).body.copies.map(
      (c: { location: { path: string[] } | null }) =>
        c.location?.path.join(" › ") ?? null,
    );
  const tree = async () =>
    (await call("/locations")).body.items.map((l: { path: string[] }) =>
      l.path.join(" › "),
    );
  return { ...app, call, create, addBook, placesOf, tree };
}

describe("locations", () => {
  it("returns the tree with book counts that include descendants", async () => {
    const { call, create } = await setup();
    const home = await create("Home");
    const living = await create("Living room", home.id);
    const shelf = await create("Shelf A", living.id);
    const study = await create("Study", home.id);
    await create("Lake house");

    const book = (title: string, locationId: string) =>
      call("/books", "POST", { title, copy: { locationId } });
    await book("Dune", shelf.id);
    await book("Momo", study.id);
    const rose = (await book("The Name of the Rose", shelf.id)).body;
    await call(`/books/${rose.id}/copies`, "POST", { locationId: living.id });

    const { body } = await call("/locations");
    expect(
      body.items.map((l: { path: string[]; bookCount: number }) => [
        l.path.join(" › "),
        l.bookCount,
      ]),
    ).toEqual([
      ["Home", 3],
      ["Home › Living room", 2],
      ["Home › Living room › Shelf A", 2],
      ["Home › Study", 1],
      ["Lake house", 0],
    ]);
  });

  it("renames and moves a location", async () => {
    const { call, create } = await setup();
    const home = await create("Home");
    const lake = await create("Lake house");
    const shelf = await create("Shelf", home.id);

    const res = await call(`/locations/${shelf.id}`, "PATCH", {
      name: "Hallway shelf",
      parentId: lake.id,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: "Hallway shelf",
      parentId: lake.id,
      path: ["Lake house", "Hallway shelf"],
    });

    const top = await call(`/locations/${shelf.id}`, "PATCH", {
      parentId: null,
    });
    expect(top.body).toMatchObject({ parentId: null, path: ["Hallway shelf"] });
  });

  it("rejects moving a location inside itself", async () => {
    const { call, create } = await setup();
    const home = await create("Home");
    const room = await create("Room", home.id);
    const shelf = await create("Shelf", room.id);

    for (const parentId of [home.id, shelf.id]) {
      const res = await call(`/locations/${home.id}`, "PATCH", { parentId });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: { code: "location_cycle" } });
    }
  });

  it("keeps names unique among siblings, ignoring case and accents", async () => {
    const { call, create } = await setup();
    const home = await create("Home");
    const lake = await create("Lake house");
    await create("Shelf", home.id);

    const twice = await call("/locations", "POST", {
      name: " shélf ",
      parentId: home.id,
    });
    expect(twice.status).toBe(409);
    expect(twice.body).toMatchObject({ error: { code: "location_exists" } });
    const top = await call("/locations", "POST", { name: "HOME" });
    expect(top.status).toBe(409);
    expect(top.body).toMatchObject({ error: { code: "location_exists" } });

    // The same name under another parent is fine.
    expect(
      (await call("/locations", "POST", { name: "Shelf", parentId: lake.id }))
        .status,
    ).toBe(201);
  });

  it("refuses renaming into a taken name but allows recasing its own", async () => {
    const { call, create } = await setup();
    const home = await create("Home");
    const shelf = await create("Shelf", home.id);
    const rack = await create("Rack", home.id);

    const taken = await call(`/locations/${rack.id}`, "PATCH", {
      name: "shelf",
    });
    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ error: { code: "location_exists" } });

    const recased = await call(`/locations/${shelf.id}`, "PATCH", {
      name: "SHELF",
    });
    expect(recased.status).toBe(200);
    expect(recased.body).toMatchObject({ name: "SHELF" });
  });

  it("refuses moving under a parent that has a child of the same name", async () => {
    const { call, create, tree } = await setup();
    const home = await create("Home");
    const lake = await create("Lake house");
    await create("Shelf", home.id);
    const lakeShelf = await create("Shelf", lake.id);
    const topShelf = await create("Shelf");

    for (const [id, parentId] of [
      [lakeShelf.id, home.id],
      [topShelf.id, home.id],
    ]) {
      const res = await call(`/locations/${id}`, "PATCH", { parentId });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: { code: "location_exists" } });
    }
    // Moving and renaming together is checked against the new parent.
    const both = await call(`/locations/${lakeShelf.id}`, "PATCH", {
      name: "Shelf",
      parentId: home.id,
    });
    expect(both.status).toBe(409);
    const renamedAway = await call(`/locations/${lakeShelf.id}`, "PATCH", {
      name: "Rack",
      parentId: home.id,
    });
    expect(renamedAway.status).toBe(200);
    expect(await tree()).toContain("Home › Rack");
  });

  it("refuses deleting into a location that has a clashing child", async () => {
    const { call, create } = await setup();
    const home = await create("Home");
    const lake = await create("Lake house");
    await create("Shelf", lake.id);
    const old = await create("Old", home.id);
    await create("shelf", old.id);

    const res = await call(
      `/locations/${old.id}?moveContentsTo=${lake.id}`,
      "DELETE",
    );
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: "location_exists" } });
    // Nothing was moved or deleted.
    expect((await call(`/locations/${old.id}`, "PATCH", {})).status).toBe(200);
  });

  it("deletes only empty locations", async () => {
    const { call, create } = await setup();
    const home = await create("Home");
    const shelf = await create("Shelf", home.id);
    const book = (
      await call("/books", "POST", {
        title: "Dune",
        copy: { locationId: shelf.id },
      })
    ).body;

    const withChild = await call(`/locations/${home.id}`, "DELETE");
    expect(withChild.status).toBe(409);
    expect(withChild.body).toMatchObject({
      error: { code: "location_not_empty" },
    });
    const withCopy = await call(`/locations/${shelf.id}`, "DELETE");
    expect(withCopy.status).toBe(409);
    expect(withCopy.body).toMatchObject({
      error: { code: "location_not_empty" },
    });

    await call(`/books/${book.id}/copies/${book.copies[0].id}`, "PATCH", {
      locationId: null,
    });
    expect((await call(`/locations/${shelf.id}`, "DELETE")).status).toBe(204);
    expect((await call(`/locations/${home.id}`, "DELETE")).status).toBe(204);
    expect((await call("/locations")).body.items).toEqual([]);
  });

  it("answers 400 for an unknown parent", async () => {
    const { call } = await setup();
    const res = await call("/locations", "POST", {
      name: "Shelf",
      parentId: "missing",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("bad_request");
    const home = (await call("/locations", "POST", { name: "Home" })).body;
    const moved = await call(`/locations/${home.id}`, "PATCH", {
      parentId: "missing",
    });
    expect(moved.status).toBe(400);
    expect(
      (await call("/locations/missing", "PATCH", { name: "Gone" })).status,
    ).toBe(404);
  });

  it("deletes a location after moving its copies and locations", async () => {
    const { call, create, addBook, placesOf, tree } = await setup();
    const home = await create("Home");
    const shelf = await create("Shelf", home.id);
    await create("Top board", shelf.id);
    const study = await create("Study", home.id);
    const dune = await addBook("Dune", shelf.id);
    const momo = await addBook("Momo", shelf.id);
    const lent = await call("/loans/lent", "POST", {
      copyId: momo.copies[0]?.id,
      contact: { name: "Lena" },
      startedOn: "2026-10-02",
    });
    expect(lent.status).toBe(201);

    const res = await call(
      `/locations/${shelf.id}?moveContentsTo=${study.id}`,
      "DELETE",
    );
    expect(res.status).toBe(204);
    expect(await placesOf(dune)).toEqual(["Home › Study"]);
    expect(await placesOf(momo)).toEqual(["Home › Study"]);
    expect(await tree()).toEqual([
      "Home",
      "Home › Study",
      "Home › Study › Top board",
    ]);
  });

  it("deletes into nowhere: copies unplaced, locations at the top", async () => {
    const { call, create, addBook, placesOf, tree } = await setup();
    const home = await create("Home");
    const shelf = await create("Shelf", home.id);
    await create("Top board", shelf.id);
    const dune = await addBook("Dune", shelf.id);

    const res = await call(
      `/locations/${shelf.id}?moveContentsTo=nowhere`,
      "DELETE",
    );
    expect(res.status).toBe(204);
    expect(await placesOf(dune)).toEqual([null]);
    expect(await tree()).toEqual(["Home", "Top board"]);
  });

  it("refuses to move the contents into the location itself", async () => {
    const { call, create, addBook, tree } = await setup();
    const home = await create("Home");
    const shelf = await create("Shelf", home.id);
    await addBook("Dune", shelf.id);

    for (const to of [home.id, shelf.id]) {
      const res = await call(
        `/locations/${home.id}?moveContentsTo=${to}`,
        "DELETE",
      );
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: { code: "location_cycle" } });
      const books = await call(`/locations/${home.id}/move-books`, "POST", {
        to,
      });
      expect(books.status).toBe(409);
      expect(books.body).toMatchObject({ error: { code: "location_cycle" } });
    }
    const missing = await call(
      `/locations/${home.id}?moveContentsTo=missing`,
      "DELETE",
    );
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ error: { code: "not_found" } });
    expect(await tree()).toEqual(["Home", "Home › Shelf"]);
  });

  it("moves all books and keeps the locations inside", async () => {
    const { call, create, addBook, placesOf, tree } = await setup();
    const home = await create("Home");
    const shelf = await create("Shelf", home.id);
    const board = await create("Top board", shelf.id);
    const study = await create("Study", home.id);
    const dune = await addBook("Dune", shelf.id);
    const momo = await addBook("Momo", shelf.id);
    const rose = await addBook("The Name of the Rose", board.id);

    const res = await call(`/locations/${shelf.id}/move-books`, "POST", {
      to: study.id,
    });
    expect(res).toEqual({ status: 200, body: { moved: 2 } });
    expect(await placesOf(dune)).toEqual(["Home › Study"]);
    expect(await placesOf(momo)).toEqual(["Home › Study"]);
    expect(await placesOf(rose)).toEqual(["Home › Shelf › Top board"]);
    expect(await tree()).toEqual([
      "Home",
      "Home › Shelf",
      "Home › Shelf › Top board",
      "Home › Study",
    ]);

    const unplaced = await call(`/locations/${study.id}/move-books`, "POST", {
      to: null,
    });
    expect(unplaced.body).toEqual({ moved: 2 });
    expect(await placesOf(dune)).toEqual([null]);
  });
});
