import { existsSync } from "node:fs";
import { join } from "node:path";
import { type FilePatterns, patternLayouts } from "@hootshelf/core";
import { describe, expect, it, vi } from "vitest";
import { setMeta } from "../../db/meta.ts";
import { bookFile } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { addEbook } from "../../test/books.ts";
import { testClock } from "../../test/clock.ts";
import { storeFilePatterns } from "../file-patterns/service.ts";
import { nameCheckSettled } from "../files/check-names.ts";

const layoutOf = (id: "series") =>
  patternLayouts.find((layout) => layout.id === id)?.patterns as FilePatterns;

type Series = {
  id: string;
  name: string;
  bookCount: number;
  createdAt: number;
};

async function setup() {
  const at = Date.parse("2026-12-14T10:00:00Z");
  const clock = testClock(at);
  const app = createTestApp(undefined, { clock });
  const adminToken = await app.setupAdmin();
  await app.request("/api/v1/users", {
    method: "POST",
    token: adminToken,
    body: { name: "Ben", email: "ben@example.com", password: "password123" },
  });
  const token =
    (await app.signIn("ben@example.com", "password123")).token ?? "";
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
    };
  };
  const allSeries = async () => (await call("/series")).body.items as Series[];
  return { ...app, at, clock, call, allSeries };
}

const hour = 60 * 60 * 1000;

describe("series", () => {
  it("lists, creates, renames and deletes series", async () => {
    const { at, call, allSeries } = await setup();
    expect(await allSeries()).toEqual([]);

    const created = await call("/series", "POST", { name: "  Harry Potter " });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      id: expect.any(String),
      name: "Harry Potter",
      bookCount: 0,
      createdAt: at,
    });

    await call("/series", "POST", { name: "Ärger im Paradies" });
    await call("/series", "POST", { name: "Dune" });
    expect((await allSeries()).map((s) => s.name)).toEqual([
      "Ärger im Paradies",
      "Dune",
      "Harry Potter",
    ]);

    const duplicate = await call("/series", "POST", { name: "harry potter" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toMatchObject({ error: { code: "series_exists" } });

    const renamed = await call(`/series/${created.body.id}`, "PATCH", {
      name: "Harry Potter (UK)",
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: "Harry Potter (UK)" });

    const taken = await call(`/series/${created.body.id}`, "PATCH", {
      name: "DUNE",
    });
    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ error: { code: "series_exists" } });

    // Renaming to its own name in different case is allowed.
    const recased = await call(`/series/${created.body.id}`, "PATCH", {
      name: "harry potter (uk)",
    });
    expect(recased.status).toBe(200);

    expect((await call(`/series/${created.body.id}`, "DELETE")).status).toBe(
      204,
    );
    expect((await allSeries()).some((s) => s.id === created.body.id)).toBe(
      false,
    );
  });

  it("moves the series's books to the folder of its new name", async () => {
    const { call, db, ebookDir } = await setup();
    const s = (await call("/series", "POST", { name: "Dune" })).body as Series;
    const book = (
      await call("/books", "POST", {
        title: "Dune",
        authors: ["Frank Herbert"],
        seriesId: s.id,
        seriesPosition: 1,
        copy: {},
      })
    ).body;
    storeFilePatterns(db, layoutOf("series"));
    const path = "Herbert, Frank/Dune/01 - Dune.epub";
    addEbook(db, ebookDir, book.id, path);

    await call(`/series/${s.id}`, "PATCH", { name: "Dune Chronicles" });
    await nameCheckSettled(db);

    expect(db.select().from(bookFile).get()?.path).toBe(
      "Herbert, Frank/Dune Chronicles/01 - Dune.epub",
    );
    expect(existsSync(join(ebookDir, "Herbert, Frank/Dune"))).toBe(false);
  });

  it("renames nothing when the files cannot be noted for a move", async () => {
    const { call, db, allSeries } = await setup();
    const s = (await call("/series", "POST", { name: "Dune" })).body as Series;
    setMeta(db, "files.names_checked", "1");
    db.$client.exec(
      "CREATE TRIGGER broken BEFORE DELETE ON meta BEGIN SELECT RAISE(ABORT, 'broken'); END",
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await call(`/series/${s.id}`, "PATCH", { name: "Emma" });

    expect(res.status).toBe(500);
    expect((await allSeries()).map((found) => found.name)).toEqual(["Dune"]);
    error.mockRestore();
  });

  it("rejects empty names and unknown series", async () => {
    const { call } = await setup();
    expect((await call("/series", "POST", { name: "   " })).status).toBe(400);
    expect(
      (await call("/series/unknown", "PATCH", { name: "Dune" })).status,
    ).toBe(404);
    expect((await call("/series/unknown", "DELETE")).status).toBe(404);
  });

  it("refuses to delete a series that still has books", async () => {
    const { call, allSeries } = await setup();
    const s = (await call("/series", "POST", { name: "Dune" })).body as Series;
    const book = (
      await call("/books", "POST", {
        title: "Dune",
        seriesId: s.id,
        seriesPosition: 1,
        copy: {},
      })
    ).body;

    expect((await allSeries())[0]?.bookCount).toBe(1);

    const refused = await call(`/series/${s.id}`, "DELETE");
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: { code: "series_not_empty" } });

    // Clearing the book's series takes the series with it.
    await call(`/books/${book.id}`, "PATCH", { seriesId: null });
    expect((await call(`/series/${s.id}`, "DELETE")).status).toBe(404);
  });
});

describe("books in a series", () => {
  it("sets, edits and clears series and decimal position on books", async () => {
    const { call } = await setup();
    const s = (await call("/series", "POST", { name: "Mistborn" }))
      .body as Series;

    const created = await call("/books", "POST", {
      title: "Secret History",
      seriesId: s.id,
      seriesPosition: 3.5,
      copy: {},
    });
    expect(created.status).toBe(201);
    expect(created.body.series).toEqual({
      id: s.id,
      name: "Mistborn",
      position: 3.5,
      books: [
        {
          id: created.body.id,
          title: "Secret History",
          position: 3.5,
          inLibrary: true,
          myStatus: null,
        },
      ],
    });

    const cleared = await call(`/books/${created.body.id}`, "PATCH", {
      seriesId: null,
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body.series).toBeNull();

    const unknown = await call("/books", "POST", {
      title: "Bad",
      seriesId: "nope",
      copy: {},
    });
    expect(unknown.status).toBe(400);
  });

  it("returns ordered series books with inLibrary and myStatus on BookDetail", async () => {
    const { call } = await setup();
    const s = (await call("/series", "POST", { name: "Harry Potter" }))
      .body as Series;

    const b2 = (
      await call("/books", "POST", {
        title: "Chamber of Secrets",
        seriesId: s.id,
        seriesPosition: 2,
        copy: {},
      })
    ).body;
    const b1 = (
      await call("/books", "POST", {
        title: "Philosopher's Stone",
        seriesId: s.id,
        seriesPosition: 1,
        copy: {},
      })
    ).body;
    const b3 = (
      await call("/books", "POST", {
        title: "Prisoner of Azkaban",
        seriesId: s.id,
        seriesPosition: 3,
        wantToRead: true,
      })
    ).body;

    await call(`/reading/books/${b1.id}/finish`, "POST", {
      date: "2026-11-01",
    });

    const detail = (await call(`/books/${b2.id}`)).body;
    expect(detail.series).toEqual({
      id: s.id,
      name: "Harry Potter",
      position: 2,
      books: [
        {
          id: b1.id,
          title: "Philosopher's Stone",
          position: 1,
          inLibrary: true,
          myStatus: "read",
        },
        {
          id: b2.id,
          title: "Chamber of Secrets",
          position: 2,
          inLibrary: true,
          myStatus: null,
        },
        {
          id: b3.id,
          title: "Prisoner of Azkaban",
          position: 3,
          inLibrary: false,
          myStatus: "want",
        },
      ],
    });
  });

  it("filters the library by series and sorts by position with pagination", async () => {
    const { call } = await setup();
    const s = (await call("/series", "POST", { name: "Dune" })).body as Series;
    await call("/books", "POST", { title: "Unrelated", copy: {} });
    await call("/books", "POST", {
      title: "Children of Dune",
      seriesId: s.id,
      seriesPosition: 3,
      copy: {},
    });
    await call("/books", "POST", {
      title: "Dune Companion",
      seriesId: s.id,
      copy: {},
    });
    await call("/books", "POST", {
      title: "Dune",
      seriesId: s.id,
      seriesPosition: 1,
      copy: {},
    });
    await call("/books", "POST", {
      title: "Dune Interlude",
      seriesId: s.id,
      seriesPosition: 1.5,
      copy: {},
    });

    const page1 = (await call(`/books?series=${s.id}&limit=2`)).body;
    expect(page1.total).toBe(4);
    expect(page1.items.map((b: { title: string }) => b.title)).toEqual([
      "Dune",
      "Dune Interlude",
    ]);
    expect(page1.items[0].series).toEqual({
      id: s.id,
      name: "Dune",
      position: 1,
    });

    const page2 = (
      await call(`/books?series=${s.id}&limit=2&cursor=${page1.nextCursor}`)
    ).body;
    expect(page2.items.map((b: { title: string }) => b.title)).toEqual([
      "Children of Dune",
      "Dune Companion",
    ]);
    expect(page2.nextCursor).toBeNull();

    // Explicit sort overrides position order.
    const byTitle = (await call(`/books?series=${s.id}&sort=title`)).body;
    expect(byTitle.items.map((b: { title: string }) => b.title)).toEqual([
      "Children of Dune",
      "Dune",
      "Dune Companion",
      "Dune Interlude",
    ]);
  });

  it("finds a series's books by its name, ignoring case and accents", async () => {
    const { call } = await setup();
    const s = (await call("/series", "POST", { name: "Ärger im Paradies" }))
      .body as Series;
    await call("/books", "POST", {
      title: "Atlas",
      seriesId: s.id,
      copy: {},
    });
    await call("/books", "POST", { title: "Unrelated", copy: {} });

    const titles = async (q: string) =>
      (
        (await call(`/books?q=${encodeURIComponent(q)}`)).body.items as {
          title: string;
        }[]
      ).map((b) => b.title);
    expect(await titles("arger im")).toEqual(["Atlas"]);
    expect(await titles("ÄRGER IM PARADIES")).toEqual(["Atlas"]);
    expect(await titles("atlas")).toEqual(["Atlas"]);
    // The title and the series name are matched one at a time, not together.
    expect(await titles("atlas arger")).toEqual([]);

    await call(`/series/${s.id}`, "PATCH", { name: "Dune" });
    expect(await titles("arger")).toEqual([]);
    expect(await titles("dune")).toEqual(["Atlas"]);
  });
});

describe("a series goes with its last book", () => {
  async function library() {
    const context = await setup();
    const { call, allSeries } = context;
    const add = async (title: string, seriesName?: string) =>
      (await call("/books", "POST", { title, seriesName, copy: {} })).body as {
        id: string;
        series: { id: string } | null;
        copies: { id: string }[];
      };
    const names = async () => (await allSeries()).map((found) => found.name);
    return { ...context, add, names };
  }

  it("goes when its last book leaves it, not with one of two", async () => {
    const { add, call, names } = await library();
    const first = await add("Dune", "Dune");
    const second = await add("Dune Messiah", "Dune");

    await call(`/books/${first.id}`, "PATCH", { seriesId: null });
    expect(await names()).toEqual(["Dune"]);
    await call(`/books/${second.id}`, "PATCH", { seriesPosition: 2 });
    expect(await names()).toEqual(["Dune"]);
    await call(`/books/${second.id}`, "PATCH", { seriesId: null });
    expect(await names()).toEqual([]);
  });

  it("goes when its last book is deleted, also for a phone that had it", async () => {
    const { add, call, names } = await library();
    const dune = await add("Dune", "Dune");
    const pulled = async () =>
      (await call("/sync/pull", "POST", { format: 11 })).body.tables.series;
    expect((await pulled()).rows).toHaveLength(1);

    await call(`/books/${dune.id}/copies/${dune.copies[0]?.id}`, "DELETE");
    expect(await names()).toEqual([]);
    expect((await pulled()).rows).toEqual([]);
  });

  it("leaves a book that moves to a new series by name with that one only", async () => {
    const { add, call, names } = await library();
    const dune = await add("Dune", "Dune");
    const moved = await call(`/books/${dune.id}`, "PATCH", {
      seriesName: "Foundation",
    });
    expect(moved.body.series.name).toBe("Foundation");
    expect(await names()).toEqual(["Foundation"]);
  });

  it("comes back under its name and with the position when that is sent again", async () => {
    const { add, call, names } = await library();
    const dune = await add("Dune", "Dune");
    await call(`/books/${dune.id}`, "PATCH", { seriesPosition: 2 });
    await call(`/books/${dune.id}`, "PATCH", { seriesId: null });

    const back = await call(`/books/${dune.id}`, "PATCH", {
      seriesName: "Dune",
      seriesPosition: 2,
    });

    expect(back.body.series).toMatchObject({ name: "Dune", position: 2 });
    expect(await names()).toEqual(["Dune"]);
  });

  it("takes an old empty series with the next change, and keeps a new one for an hour", async () => {
    const { add, call, clock, names } = await library();
    await call("/series", "POST", { name: "From before" });
    const dune = await add("Dune", "Dune");
    const emma = await add("Emma");

    clock.advance(hour - 1);
    await call(`/books/${dune.id}`, "PATCH", { seriesId: null });
    expect(await names()).toEqual(["From before"]);

    clock.advance(hour);
    await call("/series", "POST", { name: "Just made" });
    await call(`/books/${emma.id}/copies/${emma.copies[0]?.id}`, "DELETE");
    expect(await names()).toEqual(["Just made"]);
  });
});
