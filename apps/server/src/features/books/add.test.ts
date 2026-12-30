import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/app.ts";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return { status: res.status, body: await res.json() };
  };
  const add = (input: Record<string, unknown>) => call("/books", "POST", input);
  const reading = async (bookId: string) =>
    (await call(`/reading/books/${bookId}`)).body.current?.status ?? null;
  return { call, add, reading };
}

const rose = {
  title: "The Name of the Rose",
  authors: ["Umberto Eco"],
  isbns: ["9780156001311"],
};

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("adding from a lookup", () => {
  it("downloads the cover and records the catalogues", async () => {
    const { add, call } = await setup();
    const png = await sharp({
      create: { width: 40, height: 60, channels: 3, background: "#6e2f2a" },
    })
      .png()
      .toBuffer();
    const fetch = vi.fn(
      async () =>
        new Response(new Uint8Array(png), {
          headers: { "content-type": "image/png" },
        }),
    );
    vi.stubGlobal("fetch", fetch);

    const res = await add({
      ...rose,
      coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
      sources: ["openlibrary", "dnb"],
      copy: {},
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      sources: ["openlibrary", "dnb"],
      coverUrl: expect.stringMatching(/cover\?v=/),
    });
    expect(res.body).not.toHaveProperty("outcome");
    expect(res.body).not.toHaveProperty("statusKept");
    expect(fetch).toHaveBeenCalledOnce();
    const cover = await call(`/books/${res.body.id}`);
    expect(cover.body.thumbnailUrl).not.toBeNull();
  });

  it("names a catalogue once that is stored twice", async () => {
    const { add } = await setup();
    const res = await add({
      ...rose,
      sources: ["dnb", "openlibrary", "openlibrary"],
      copy: {},
    });
    expect(res.body).toMatchObject({ sources: ["dnb", "openlibrary"] });
  });

  it("adds the book without a cover when the download fails", async () => {
    const { add } = await setup();
    vi.stubGlobal("fetch", async () => new Response(null, { status: 500 }));
    const res = await add({
      ...rose,
      coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
      sources: ["openlibrary"],
      copy: {},
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ coverUrl: null, copies: [{}] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("not stored"));
  });
});

describe("ownership", () => {
  it("puts a copy in the library at the chosen location", async () => {
    const { add, call } = await setup();
    const shelf = (await call("/locations", "POST", { name: "Shelf A" })).body;
    const res = await add({ ...rose, copy: { locationId: shelf.id } });
    expect(res.body).toMatchObject({
      sources: [],
      copies: [{ location: { path: ["Shelf A"] } }],
    });
    expect((await call("/books")).body.total).toBe(1);
  });

  it("records a borrowed book from the given day without a copy", async () => {
    const { add, call } = await setup();
    const res = await add({
      ...rose,
      borrowedFrom: { name: "Lena" },
      borrowedOn: "2026-11-02",
      borrowedDueOn: "2026-12-01",
    });
    expect(res.body).toMatchObject({ copies: [] });
    const borrowed = (await call("/loans/borrowed")).body.items;
    expect(borrowed).toMatchObject([
      {
        book: { id: res.body.id },
        contact: { name: "Lena" },
        startedOn: "2026-11-02",
        dueOn: "2026-12-01",
        copy: null,
      },
    ]);
    expect((await call("/books")).body.total).toBe(0);

    const early = await add({
      title: "Momo",
      borrowedFrom: { name: "Lena" },
      borrowedOn: "2026-11-02",
      borrowedDueOn: "2026-11-01",
    });
    expect(early.body.error.code).toBe("due_before_start");
  });

  it("needs the day a borrowed book was borrowed", async () => {
    const { add } = await setup();
    const res = await add({ ...rose, borrowedFrom: { name: "Lena" } });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: "validation_failed" });
    expect(res.body.error.message).toContain("borrowedOn");
  });

  it("puts the book on the reading list without a copy", async () => {
    const { add, call, reading } = await setup();
    const res = await add({ ...rose, wantToRead: true });
    expect(res.body).toMatchObject({ copies: [] });
    expect(await reading(res.body.id)).toBe("want");
    expect((await call("/books")).body.total).toBe(0);
  });

  it("refuses more than one ownership", async () => {
    const { add } = await setup();
    const res = await add({ ...rose, copy: {}, wantToRead: true });
    expect(res.status).toBe(400);
  });

  it("refuses an unknown person before creating anything", async () => {
    const { add } = await setup();
    const res = await add({
      ...rose,
      borrowedFrom: { id: "nobody" },
      borrowedOn: "2026-11-02",
    });
    expect(res.status).toBe(400);
    const again = await add({ ...rose, wantToRead: true });
    expect(again.status).toBe(201);
  });
});

describe("always creating a new book", () => {
  it("needs exactly one first ownership", async () => {
    const { add, call } = await setup();
    for (const ownership of [
      {},
      { wantToRead: false },
      { copy: {}, wantToRead: true },
    ]) {
      const res = await add({ ...rose, ...ownership });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("validation_failed");
    }
    expect((await call("/books")).body.total).toBe(0);
  });

  it("takes the sort key it is given, else guesses one", async () => {
    const { add } = await setup();
    const given = await add({ ...rose, sortAs: "Rose, Name of the", copy: {} });
    expect(given.body.sortAs).toBe("Rose, Name of the");
    const guessed = await add({
      title: "Dune",
      authors: ["Frank Herbert"],
      sortAs: "",
      copy: {},
    });
    expect(guessed.body.sortAs).toBe("Herbert, Frank");
  });

  it("refuses an ISBN taken meanwhile with 409 isbn_taken", async () => {
    const { add } = await setup();
    const existing = (await add({ ...rose, wantToRead: true })).body;
    for (const extra of [
      { copy: {} },
      { wantToRead: true },
      { borrowedFrom: { name: "Lena" }, borrowedOn: "2026-11-02" },
    ]) {
      const res = await add({
        ...rose,
        isbns: ["0-15-600131-4"],
        ...extra,
      });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({
        code: "isbn_taken",
        bookId: existing.id,
      });
    }
  });

  it("creates a separate book when title and first author match another ISBN", async () => {
    const { add, call } = await setup();
    const existing = (await add({ ...rose, copy: {} })).body;
    const res = await add({
      title: "the name of the rose.",
      authors: [" UMBERTO ECO "],
      isbns: ["9780544176560"],
      copy: {},
    });
    expect(res.status).toBe(201);
    expect(res.body.id).not.toBe(existing.id);
    expect((await call("/books")).body.total).toBe(2);
  });
});

describe("adding to a known book through its own routes", () => {
  it("adds a copy, a borrowed loan and another ISBN to a known book", async () => {
    const { add, call } = await setup();
    const existing = (await add({ ...rose, wantToRead: true })).body;

    const withIsbn = await call(`/books/${existing.id}`, "PATCH", {
      isbns: [...existing.isbns, "9780544176560"],
    });
    expect(withIsbn.status).toBe(200);
    expect(withIsbn.body.isbns).toEqual(["9780156001311", "9780544176560"]);

    const withCopy = await call(`/books/${existing.id}/copies`, "POST", {});
    expect(withCopy.status).toBe(201);
    expect(withCopy.body.copies).toHaveLength(1);
    expect((await call("/books")).body.total).toBe(1);

    const borrowed = await call("/loans/borrowed", "POST", {
      bookId: existing.id,
      contact: { name: "Lena" },
      startedOn: "2026-11-02",
    });
    expect(borrowed.status).toBe(201);
    expect((await call("/loans/borrowed")).body.total).toBe(1);
  });

  it("leaves an existing reading status unchanged when ifCurrent is null", async () => {
    const { add, call, reading } = await setup();
    const owned = (await add({ ...rose, copy: {} })).body;

    const first = await call(`/reading/books/${owned.id}`, "PUT", {
      status: "want",
      date: "2026-11-01",
      ifCurrent: null,
    });
    expect(first.status).toBe(200);
    expect(await reading(owned.id)).toBe("want");

    await call(`/reading/books/${owned.id}`, "PUT", {
      status: "reading",
      date: "2026-11-01",
    });
    const refused = await call(`/reading/books/${owned.id}`, "PUT", {
      status: "want",
      date: "2026-11-02",
      ifCurrent: null,
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("reading_changed");
    expect(await reading(owned.id)).toBe("reading");
  });
});

describe("seriesName on add and edit", () => {
  it("creates a new series together with the book", async () => {
    const { add, call } = await setup();
    const res = await add({
      ...rose,
      seriesName: "  Dune Chronicles  ",
      seriesPosition: 1.5,
      copy: {},
    });
    expect(res.status).toBe(201);
    expect(res.body.series).toMatchObject({
      name: "Dune Chronicles",
      position: 1.5,
    });
    const allSeries = (await call("/series")).body.items;
    expect(allSeries).toMatchObject([
      { id: res.body.series.id, name: "Dune Chronicles", bookCount: 1 },
    ]);
  });

  it("reuses an existing series ignoring case and accents", async () => {
    const { add, call } = await setup();
    const existing = (await call("/series", "POST", { name: "Ärger im Café" }))
      .body;
    const res = await add({
      ...rose,
      seriesName: "arger im cafe",
      seriesPosition: 2,
      copy: {},
    });
    expect(res.status).toBe(201);
    expect(res.body.series).toMatchObject({
      id: existing.id,
      name: "Ärger im Café",
      position: 2,
    });
    expect((await call("/series")).body.items).toHaveLength(1);
  });

  it("leaves no series behind when adding a book fails", async () => {
    const { add, call } = await setup();
    await add({ ...rose, copy: {} });

    const duplicateIsbn = await add({
      ...rose,
      seriesName: "Ghost Series",
      copy: {},
    });
    expect(duplicateIsbn.status).toBe(409);
    expect(duplicateIsbn.body.error.code).toBe("isbn_taken");

    const unknownPerson = await add({
      title: "Another Book",
      seriesName: "Another Ghost",
      borrowedFrom: { id: "nobody" },
      borrowedOn: "2026-11-02",
    });
    expect(unknownPerson.status).toBe(400);

    expect((await call("/series")).body.items).toEqual([]);
  });

  it("rejects giving both seriesId and seriesName", async () => {
    const { add, call } = await setup();
    const existing = (await call("/series", "POST", { name: "Dune" })).body;

    const both = await add({
      ...rose,
      seriesId: existing.id,
      seriesName: "New Series",
      copy: {},
    });
    expect(both.status).toBe(400);
    expect(both.body.error.code).toBe("validation_failed");

    const nullAndName = await add({
      ...rose,
      seriesId: null,
      seriesName: "New Series",
      copy: {},
    });
    expect(nullAndName.status).toBe(400);
    expect(nullAndName.body.error.code).toBe("validation_failed");

    expect((await call("/series")).body.items).toHaveLength(1);
  });

  it("creates or reuses a series when editing a book and rolls back on failure", async () => {
    const { add, call } = await setup();
    const first = (await add({ ...rose, copy: {} })).body;
    const second = (
      await add({
        title: "Foucault's Pendulum",
        isbns: ["9780544176560"],
        copy: {},
      })
    ).body;

    // Refused edit (taken ISBN) leaves no series behind.
    const refused = await call(`/books/${second.id}`, "PATCH", {
      isbns: rose.isbns,
      seriesName: "Never Created",
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("isbn_taken");
    expect((await call("/series")).body.items).toEqual([]);

    // Giving both seriesId and seriesName on edit is rejected.
    const both = await call(`/books/${first.id}`, "PATCH", {
      seriesId: null,
      seriesName: "Eco Novels",
    });
    expect(both.status).toBe(400);
    expect(both.body.error.code).toBe("validation_failed");
    expect((await call("/series")).body.items).toEqual([]);

    // Valid edit creates the series and assigns position.
    const edited = await call(`/books/${first.id}`, "PATCH", {
      seriesName: "Éco Novels",
      seriesPosition: 1,
    });
    expect(edited.status).toBe(200);
    expect(edited.body.series).toMatchObject({
      name: "Éco Novels",
      position: 1,
    });

    // Editing another book with different case/accents reuses the series.
    const reused = await call(`/books/${second.id}`, "PATCH", {
      seriesName: "eco novels",
      seriesPosition: 2,
    });
    expect(reused.status).toBe(200);
    expect(reused.body.series).toMatchObject({
      id: edited.body.series.id,
      name: "Éco Novels",
      position: 2,
    });
    expect((await call("/series")).body.items).toHaveLength(1);
  });
});

describe("starting to read a book while adding it", () => {
  it("gives it the status reading, also a wanted one", async () => {
    const { add, reading } = await setup();
    const added = await add({
      title: "Momo",
      wantToRead: true,
      startedOn: "2020-05-01",
    });
    expect(added.status).toBe(201);
    expect(await reading(added.body.id)).toBe("reading");
  });

  it("creates nothing for a day in the future", async () => {
    const { add, call } = await setup();
    const refused = await add({
      title: "Momo",
      copy: {},
      startedOn: "2999-01-01",
    });
    expect(refused.body.error.code).toBe("day_in_future");
    expect((await call("/books", "GET")).body.items ?? []).toEqual([]);
  });
});
