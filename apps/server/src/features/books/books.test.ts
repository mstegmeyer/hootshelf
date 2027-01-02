import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { guessSortKey } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { book, bookFile, copy, genre } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { recordedResponse } from "../metadata/fixtures/recorded.ts";
import { deleteBookIfUnreferenced } from "./service.ts";
import { setup } from "./test-setup.ts";

describe("sort key guess", () => {
  it.each([
    [["Umberto Eco"], "Eco, Umberto"],
    [["Ursula K. Le Guin", "Someone Else"], "Le Guin, Ursula K."],
    [["Ludwig van Beethoven"], "van Beethoven, Ludwig"],
    [["Johann Wolfgang von Goethe"], "von Goethe, Johann Wolfgang"],
    [["Michael Ende"], "Ende, Michael"],
    [["Cicero"], "Cicero"],
    [["Eco, Umberto"], "Eco, Umberto"],
    [[], ""],
  ])("%j sorts as %j", (authors, key) => {
    expect(guessSortKey(authors)).toBe(key);
  });
});

describe("books", () => {
  it("creates a book with normalised ISBNs and a first copy", async () => {
    const { call, addBook } = await setup();
    const shelf = (await call("/locations", "POST", { name: "Shelf A" })).body;
    const book = await addBook({
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
      pageCount: 536,
      publishedYear: 1983,
      isbns: ["0-15-600131-4", "978-0-15-600131-1"],
      copy: { locationId: shelf.id, format: "paperback" },
    });
    expect(book).toMatchObject({
      title: "The Name of the Rose",
      isbns: ["9780156001311"],
      createdBy: { name: "Admin" },
      copies: [{ format: "paperback", location: { path: ["Shelf A"] } }],
    });

    const invalid = await call("/books", "POST", {
      title: "X",
      isbns: ["0-15-600131-3"],
      copy: {},
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body).toMatchObject({ error: { code: "invalid_isbn" } });
    const edited = await call(`/books/${book.id}`, "PATCH", {
      isbns: ["not an isbn"],
    });
    expect(edited.status).toBe(400);
    expect(edited.body).toMatchObject({ error: { code: "invalid_isbn" } });
  });

  it("stores the length of an audiobook in milliseconds", async () => {
    const { call, addBook } = await setup();
    const book = await addBook({ title: "Heard", duration: 36_000_000 });
    expect(book.duration).toBe(36_000_000);

    const edited = await call(`/books/${book.id}`, "PATCH", {
      duration: 40_000_000,
    });
    expect(edited.body.duration).toBe(40_000_000);
    expect((await call(`/books/${book.id}`)).body.duration).toBe(40_000_000);
    expect(
      (await call(`/books/${book.id}`, "PATCH", { duration: 0 })).status,
    ).toBe(400);
  });

  it("answers 409 with the existing book for a known ISBN", async () => {
    const { call, addBook } = await setup();
    const rose = await addBook({ title: "Rose", isbns: ["9780156001311"] });
    const other = await addBook({ title: "Dune" });

    const created = await call("/books", "POST", {
      title: "Rose again",
      isbns: ["0156001314"],
      copy: {},
    });
    expect(created.status).toBe(409);
    expect(created.body).toMatchObject({
      error: { code: "isbn_taken", bookId: rose.id },
    });

    const edited = await call(`/books/${other.id}`, "PATCH", {
      isbns: ["9780156001311"],
    });
    expect(edited.status).toBe(409);
    expect(edited.body.error.bookId).toBe(rose.id);

    const own = await call(`/books/${rose.id}`, "PATCH", {
      title: "The Name of the Rose",
      isbns: ["9780156001311", "9780544176560"],
    });
    expect(own.status).toBe(200);
    expect(own.body.isbns).toEqual(["9780156001311", "9780544176560"]);
  });

  it("guesses the sort key and lets an edit override or reset it", async () => {
    const { addBook, call, titles } = await setup();
    const eco = await addBook({ title: "Baudolino", authors: ["Umberto Eco"] });
    await addBook({ title: "Dune", authors: ["Frank Herbert"] });
    expect((await call(`/books/${eco.id}`)).body.sortAs).toBe("Eco, Umberto");

    let res = await call(`/books/${eco.id}`, "PATCH", { sortAs: "Zeta" });
    expect(res.body.sortAs).toBe("Zeta");
    expect(await titles("sort=author")).toEqual(["Dune", "Baudolino"]);

    res = await call(`/books/${eco.id}`, "PATCH", { title: "Baudolino" });
    expect(res.body.sortAs).toBe("Zeta");

    res = await call(`/books/${eco.id}`, "PATCH", { sortAs: "" });
    expect(res.body.sortAs).toBe("Eco, Umberto");

    await call(`/books/${eco.id}`, "PATCH", { sortAs: "Zeta" });
    res = await call(`/books/${eco.id}`, "PATCH", {
      authors: ["Italo Calvino"],
      sortAs: "",
    });
    expect(res.body.sortAs).toBe("Calvino, Italo");
    expect(res.body.authors).toEqual(["Italo Calvino"]);
  });
});

describe("removing copies", () => {
  it("deletes a book without references and its cover files", async () => {
    const { app, db, paths, clock, call, token } = await setup();
    const book = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body;
    expect((await uploadCover(app, token, book.id)).status).toBe(200);
    db.delete(copy).run();
    const covers = paths.coversDir;
    expect(readdirSync(covers)).toHaveLength(2);

    expect(await deleteBookIfUnreferenced(db, paths, clock, book.id)).toEqual({
      kept: false,
      inLibrary: false,
    });
    expect(readdirSync(covers)).toHaveLength(0);
  });
});

describe("covers", () => {
  it("stores a cover and a thumbnail and serves both", async () => {
    const { app, paths, request, token, addBook } = await setup();
    const book = await addBook({ title: "Dune" });

    const res = await uploadCover(app, token, book.id);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.coverUrl).toMatch(/^\/api\/v1\/books\/.+\/cover\?v=/);

    const full = await request(body.coverUrl, { token });
    expect(full.headers.get("content-type")).toBe("image/jpeg");
    const thumb = await request(body.thumbnailUrl, { token });
    expect((await sharp(await full.arrayBuffer()).metadata()).width).toBe(600);
    expect((await sharp(await thumb.arrayBuffer()).metadata()).width).toBe(320);

    const covers = paths.coversDir;
    await uploadCover(app, token, book.id);
    expect(readdirSync(covers)).toHaveLength(2);
    const replaced = new URL(body.coverUrl, "http://localhost").searchParams;
    expect(existsSync(join(covers, replaced.get("v") ?? ""))).toBe(false);
  });

  it("removes a cover with its files", async () => {
    const { app, paths, call, request, token, addBook } = await setup();
    const book = await addBook({ title: "Dune" });
    const { coverUrl } = await (await uploadCover(app, token, book.id)).json();

    const res = await call(`/books/${book.id}/cover`, "DELETE");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ coverUrl: null, thumbnailUrl: null });
    expect(readdirSync(paths.coversDir)).toHaveLength(0);
    expect((await request(coverUrl, { token })).status).toBe(404);

    expect((await call(`/books/${book.id}/cover`, "DELETE")).status).toBe(200);
    expect((await call("/books/unknown/cover", "DELETE")).status).toBe(404);
  });

  it("rejects files that are not images", async () => {
    const { app, token, addBook } = await setup();
    const book = await addBook({ title: "Dune" });
    const res = await uploadCover(app, token, book.id, new Blob(["text"]));
    expect(res.status).toBe(400);
  });

  it("rejects drawings and images with too many pixels", async () => {
    const { app, token, addBook } = await setup();
    const book = await addBook({ title: "Dune" });
    const drawing =
      '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="90"/>';
    const huge = await sharp({
      create: { width: 8193, height: 6144, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    for (const image of [drawing, new Uint8Array(huge)]) {
      const res = await uploadCover(app, token, book.id, new Blob([image]));
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({
        error: { code: "invalid_image" },
      });
    }
  });

  it("refuses a cover over 10 MB before reading it", async () => {
    const { app, token, addBook } = await setup();
    const book = await addBook({ title: "Dune" });
    const huge = new Blob([new Uint8Array(11 * 1024 * 1024)]);
    const res = await uploadCover(app, token, book.id, huge);
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({
      error: { code: "file_too_large" },
    });
  });

  it("lets only the current cover's address be kept for good", async () => {
    const { app, request, token, addBook } = await setup();
    const book = await addBook({ title: "Dune" });
    const first = (await (await uploadCover(app, token, book.id)).json())
      .coverUrl as string;
    const current = (await (await uploadCover(app, token, book.id)).json())
      .coverUrl as string;
    const cacheControl = async (url: string) =>
      (await request(url, { token })).headers.get("cache-control");

    expect(await cacheControl(current)).toBe(
      "private, max-age=31536000, immutable",
    );
    expect(await cacheControl(first)).toBe("private, no-cache");
    expect(await cacheControl(`/api/v1/books/${book.id}/cover`)).toBe(
      "private, no-cache",
    );
  });
});

describe("looking up a cover", () => {
  /** The recorded catalogue answers, with an image for every cover found. */
  async function stubCatalogues() {
    const png = await sharp({
      create: { width: 40, height: 60, channels: 3, background: "#2e4a62" },
    })
      .png()
      .toBuffer();
    const fetch = vi.fn(async (input: URL) => {
      const { status, body, contentType } = recordedResponse(new URL(input));
      return status === 200 && contentType.startsWith("image/")
        ? new Response(new Uint8Array(png), {
            headers: { "content-type": "image/png" },
          })
        : new Response(body, {
            status,
            headers: { "content-type": contentType },
          });
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("tries the book's ISBNs in turn and stores the first cover found", async () => {
    const { call, request, token, addBook } = await setup({
      DNB_COVERS_URL: "https://portal.dnb.de/opac/mvb/cover",
    });
    const book = await addBook({
      title: "Der Teepalast",
      isbns: ["9780000000002", "9783442492114"],
    });
    await stubCatalogues();
    const res = await call(`/books/${book.id}/cover/lookup`, "POST");
    expect(res.status).toBe(200);
    expect(res.body.coverUrl).toMatch(/^\/api\/v1\/books\/.+\/cover\?v=/);
    const cover = await request(res.body.coverUrl, { token });
    expect(cover.headers.get("content-type")).toBe("image/jpeg");
  });

  it("answers 404 when no catalogue has a cover", async () => {
    const { call, addBook } = await setup();
    const book = await addBook({ title: "Codex", isbns: ["9780000000002"] });
    await stubCatalogues();
    const res = await call(`/books/${book.id}/cover/lookup`, "POST");
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: "cover_not_found" } });
    expect((await call(`/books/${book.id}`)).body.coverUrl).toBeNull();
  });

  it("answers 502 when the catalogues cannot be reached", async () => {
    const { call, addBook } = await setup();
    const book = await addBook({ title: "Codex", isbns: ["9783442492114"] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const res = await call(`/books/${book.id}/cover/lookup`, "POST");
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ error: { code: "metadata_unavailable" } });
  });

  it("answers 404 for a book without ISBNs without asking anyone", async () => {
    const { call, addBook } = await setup();
    const book = await addBook({ title: "Codex" });
    const fetch = await stubCatalogues();
    const res = await call(`/books/${book.id}/cover/lookup`, "POST");
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      error: {
        code: "cover_not_found",
        message: expect.stringContaining("Choose cover"),
      },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("replaces only the cover with the one chosen", async () => {
    const { call, request, token, addBook } = await setup({
      DNB_COVERS_URL: "https://portal.dnb.de/opac/mvb/cover",
    });
    const book = await addBook({ title: "Mein Titel" });
    await stubCatalogues();
    const res = await call(`/books/${book.id}/cover/choose`, "POST", {
      url: "https://portal.dnb.de/opac/mvb/cover?isbn=9783442492114",
    });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe("Mein Titel");
    const cover = await request(res.body.coverUrl, { token });
    expect(cover.headers.get("content-type")).toBe("image/jpeg");
  });

  it("refuses to load a chosen cover from anywhere else", async () => {
    const { call, addBook } = await setup();
    const book = await addBook({ title: "Codex" });
    const fetch = await stubCatalogues();
    const res = await call(`/books/${book.id}/cover/choose`, "POST", {
      url: "http://192.168.0.1/cover.jpg",
    });
    expect(res.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps the cover when the chosen one does not come", async () => {
    const { app, call, token, addBook } = await setup();
    const book = await addBook({ title: "Codex" });
    const before = await (await uploadCover(app, token, book.id)).json();
    await stubCatalogues();
    const res = await call(`/books/${book.id}/cover/choose`, "POST", {
      url: "https://covers.openlibrary.org/b/id/1-L.jpg",
    });
    expect(res.status).toBe(502);
    expect((await call(`/books/${book.id}`)).body.coverUrl).toBe(
      before.coverUrl,
    );
  });

  it("returns 404 when the cover file is missing on disk", async () => {
    const { app, token, paths, addBook } = await setup();
    const { rmSync } = await import("node:fs");
    const book = await addBook({ title: "Vanished Cover", copy: {} });
    expect((await uploadCover(app, token, book.id)).status).toBe(200);
    rmSync(paths.coversDir, { recursive: true, force: true });
    const res = await app.request(`/api/v1/books/${book.id}/cover`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(404);
  });

  it("refuses shrinking or clearing pageCount or duration below logged progress", async () => {
    const { call, addBook } = await setup();
    const book = await addBook({
      title: "Long Read",
      pageCount: 400,
      duration: 3_600_000,
      copy: {},
    });
    await call(`/reading/books/${book.id}`, "PUT", {
      status: "reading",
      date: "2026-11-01",
    });
    await call(`/reading/books/${book.id}/progress`, "POST", {
      date: "2026-11-02",
      page: 200,
    });
    await call(`/reading/books/${book.id}/progress`, "POST", {
      date: "2026-11-03",
      time: 1_800_000,
    });

    const shrinkPages = await call(`/books/${book.id}`, "PATCH", {
      pageCount: 150,
    });
    expect(shrinkPages.status).toBe(400);
    expect(shrinkPages.body.error.code).toBe("beyond_last_page");
    expect(shrinkPages.body.error.page).toBe(200);

    const clearPages = await call(`/books/${book.id}`, "PATCH", {
      pageCount: null,
    });
    expect(clearPages.status).toBe(400);
    expect(clearPages.body.error.code).toBe("beyond_last_page");

    const shrinkTime = await call(`/books/${book.id}`, "PATCH", {
      duration: 1_000_000,
    });
    expect(shrinkTime.status).toBe(400);
    expect(shrinkTime.body.error.code).toBe("beyond_end");

    const clearTime = await call(`/books/${book.id}`, "PATCH", {
      duration: null,
    });
    expect(clearTime.status).toBe(400);
    expect(clearTime.body.error.code).toBe("beyond_end");

    const okPages = await call(`/books/${book.id}`, "PATCH", {
      pageCount: 200,
    });
    expect(okPages.status).toBe(200);
  });
});

describe("changing several books at once", () => {
  it("sets and clears the genre of several books", async () => {
    const { call, addBook, titles } = await setup();
    const crime = (await call("/genres", "POST", { name: "Whodunit" }))
      .body as {
      id: string;
    };
    const one = await addBook({ title: "One" });
    const two = await addBook({ title: "Two", genreId: crime.id });
    await addBook({ title: "Three" });

    const res = await call("/books/genre", "POST", {
      bookIds: [one.id, two.id],
      genreId: crime.id,
    });
    expect(res.body).toEqual({
      changed: 1,
      before: [{ bookId: one.id, genreId: null }],
    });
    expect(await titles(`genre=${crime.id}&sort=title`)).toEqual([
      "One",
      "Two",
    ]);

    const cleared = await call("/books/genre", "POST", {
      bookIds: [two.id],
      genreId: null,
    });
    expect(cleared.body).toMatchObject({ changed: 1 });
    expect(await titles("genre=none&sort=title")).toEqual(["Three", "Two"]);
  });

  it("takes a change of genre back, but not for what changed since", async () => {
    const { db, call, addBook, titles } = await setup();
    const newGenre = async (name: string) =>
      (await call("/genres", "POST", { name })).body as { id: string };
    const crime = await newGenre("Whodunit");
    const poems = await newGenre("Verses");
    const gone = await newGenre("Gone");
    const one = await addBook({ title: "One" });
    const two = await addBook({ title: "Two", genreId: poems.id });
    const three = await addBook({ title: "Three", genreId: gone.id });
    const res = await call("/books/genre", "POST", {
      bookIds: [one.id, two.id, three.id],
      genreId: crime.id,
    });
    const { before } = res.body as { before: unknown[] };
    expect(before).toHaveLength(3);
    await call(`/books/${two.id}`, "PATCH", { genreId: null });
    db.update(book)
      .set({ genreId: null })
      .where(eq(book.genreId, gone.id))
      .run();
    db.delete(genre).where(eq(genre.id, gone.id)).run();
    db.update(book)
      .set({ genreId: crime.id })
      .where(eq(book.id, three.id))
      .run();

    const unknown = await call("/books/genre/back", "POST", {
      items: before,
      from: "nope",
    });
    expect(unknown.body).toEqual({ changed: 0, skipped: 3 });

    const back = await call("/books/genre/back", "POST", {
      items: before,
      from: crime.id,
    });
    expect(back).toEqual({ status: 200, body: { changed: 1, skipped: 2 } });
    expect(await titles("genre=none&sort=title")).toEqual(["One", "Two"]);
    expect(await titles(`genre=${crime.id}`)).toEqual(["Three"]);

    // Sent again, the one that is back already counts as taken back.
    const again = await call("/books/genre/back", "POST", {
      items: before,
      from: crime.id,
    });
    expect(again.body).toEqual({ changed: 1, skipped: 2 });
  });

  it("answers 404 for an unknown book or genre and changes nothing", async () => {
    const { call, addBook, titles } = await setup();
    const crime = (await call("/genres", "POST", { name: "Whodunit" }))
      .body as {
      id: string;
    };
    const one = await addBook({ title: "One" });
    for (const body of [
      { bookIds: [one.id, "nope"], genreId: crime.id },
      { bookIds: [one.id], genreId: "nope" },
    ]) {
      const res = await call("/books/genre", "POST", body);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ error: { code: "not_found" } });
    }
    expect(await titles("genre=none")).toEqual(["One"]);
  });
});

describe("removing books", () => {
  it("removes every copy and file and deletes the books", async () => {
    const { db, paths, call, addBook, lend, titles } = await setup();
    const one = await addBook({ title: "One", isbns: ["9780156001311"] });
    await call(`/books/${one.id}/copies`, "POST", {});
    const two = await addBook({ title: "Two" });
    db.insert(bookFile)
      .values({
        bookId: two.id,
        format: "epub",
        path: "Two.epub",
        size: 1,
        sha256: "two",
        uploadSha256: "two",
      })
      .run();
    writeFileSync(join(paths.ebookDir, "Two.epub"), "x");
    const other = await addBook({ title: "Other" });
    lend(other.id, other.copies[0]?.id ?? "", "2026-10-05");

    const res = await call("/books/remove", "POST", {
      bookIds: [one.id, two.id, one.id],
    });
    expect(res).toEqual({
      status: 200,
      body: { removed: 2, kept: [], inLibrary: [] },
    });
    expect((await call(`/books/${one.id}`)).status).toBe(404);
    expect((await call(`/books/${two.id}`)).status).toBe(404);
    expect(existsSync(join(paths.ebookDir, "Two.epub"))).toBe(false);
    expect(db.select().from(copy).all()).toHaveLength(1);
    expect(await titles()).toEqual(["Other"]);
    // The ISBN is free again.
    await addBook({ title: "One", isbns: ["9780156001311"] });

    // A loan that ended does not refuse the removal but keeps the book.
    const returned = await call("/books/remove", "POST", {
      bookIds: [other.id],
    });
    expect(returned.body).toEqual({
      removed: 0,
      kept: [other.id],
      inLibrary: [],
    });
    expect((await call(`/books/${other.id}`)).status).toBe(200);
  });

  it("keeps the copies and files that are not among the confirmed ones, and their book", async () => {
    const { db, paths, call, addBook, lend, titles } = await setup();
    const book = await addBook({ title: "Dune" });
    const confirmed = {
      copyIds: book.copies.map((c: { id: string }) => c.id),
      files: [],
    };
    // Added since, and even lent out: it does not hold the others back.
    const added = await call(`/books/${book.id}/copies`, "POST", {});
    const addedId = added.body.copies.find(
      (c: { id: string }) => !confirmed.copyIds.includes(c.id),
    ).id;
    lend(book.id, addedId);
    const { id: fileId } = db
      .insert(bookFile)
      .values({
        bookId: book.id,
        format: "epub",
        path: "Dune.epub",
        size: 1,
        sha256: "dune",
        uploadSha256: "dune",
      })
      .returning({ id: bookFile.id })
      .get();
    writeFileSync(join(paths.ebookDir, "Dune.epub"), "x");

    const res = await call("/books/remove", "POST", {
      bookIds: [book.id],
      only: confirmed,
    });
    expect(res).toEqual({
      status: 200,
      body: { removed: 0, kept: [book.id], inLibrary: [book.id] },
    });
    const kept = (await call(`/books/${book.id}`)).body;
    expect(kept.copies).toEqual([expect.objectContaining({ id: addedId })]);
    expect(kept.files).toEqual([expect.objectContaining({ id: fileId })]);
    expect(existsSync(join(paths.ebookDir, "Dune.epub"))).toBe(true);
    expect(await titles()).toEqual(["Dune"]);
  });

  it("removes a book whose copies and files were all confirmed, unless one is lent out", async () => {
    const { call, addBook, lend, titles } = await setup();
    const free = await addBook({ title: "Free" });
    const lent = await addBook({ title: "Lent" });
    lend(lent.id, lent.copies[0]?.id ?? "");
    const only = {
      copyIds: [free.copies[0]?.id, lent.copies[0]?.id],
      files: [],
    };

    const refused = await call("/books/remove", "POST", {
      bookIds: [free.id, lent.id],
      only,
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({
      code: "copy_lent",
      bookId: lent.id,
    });
    expect(await titles("sort=title")).toEqual(["Free", "Lent"]);

    const res = await call("/books/remove", "POST", {
      bookIds: [free.id],
      only,
    });
    expect(res.body).toEqual({ removed: 1, kept: [], inLibrary: [] });
    expect(await titles()).toEqual(["Lent"]);
  });

  it("keeps a book that somebody has read", async () => {
    const { call, addBook, read, titles } = await setup();
    const book = await addBook({ title: "Dune" });
    read(book.id, "read");

    const res = await call("/books/remove", "POST", { bookIds: [book.id] });
    expect(res.body).toEqual({ removed: 0, kept: [book.id], inLibrary: [] });
    expect((await call(`/books/${book.id}`)).body.copies).toEqual([]);
    expect(await titles()).toEqual([]);
  });

  it("refuses while a copy is lent out and changes nothing", async () => {
    const { call, addBook, lend, titles } = await setup();
    const free = await addBook({ title: "Free" });
    const lent = await addBook({ title: "Lent" });
    lend(lent.id, lent.copies[0]?.id ?? "");

    const res = await call("/books/remove", "POST", {
      bookIds: [free.id, lent.id],
    });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: { code: "copy_lent", bookId: lent.id },
    });
    expect(await titles("sort=title")).toEqual(["Free", "Lent"]);
  });

  it("counts a book that is gone as removed", async () => {
    const { call, addBook, titles } = await setup();
    const one = await addBook({ title: "One" });
    const two = await addBook({ title: "Two" });

    const first = await call("/books/remove", "POST", { bookIds: [one.id] });
    expect(first).toEqual({
      status: 200,
      body: { removed: 1, kept: [], inLibrary: [] },
    });
    const again = await call("/books/remove", "POST", { bookIds: [one.id] });
    expect(again).toEqual({
      status: 200,
      body: { removed: 1, kept: [], inLibrary: [] },
    });

    const mixed = await call("/books/remove", "POST", {
      bookIds: [one.id, two.id, "nope"],
    });
    expect(mixed).toEqual({
      status: 200,
      body: { removed: 3, kept: [], inLibrary: [] },
    });
    expect(await titles()).toEqual([]);

    const unknown = await call("/books/remove", "POST", { bookIds: ["nope"] });
    expect(unknown).toEqual({
      status: 200,
      body: { removed: 1, kept: [], inLibrary: [] },
    });
  });

  it("goes on with the next book when a file cannot be removed", async () => {
    const { db, paths, call, addBook, titles } = await setup();
    const first = await addBook({ title: "First", isbns: ["9780156001311"] });
    const second = await addBook({ title: "Second", isbns: ["9780441172719"] });
    for (const [b, name] of [
      [first, "First.epub"],
      [second, "Second.epub"],
    ] as const) {
      db.insert(bookFile)
        .values({
          bookId: b.id,
          format: "epub",
          path: name,
          size: 1,
          sha256: name,
          uploadSha256: name,
        })
        .run();
    }
    // A folder where the file should be: removing it fails.
    mkdirSync(join(paths.ebookDir, "First.epub", "inside"), {
      recursive: true,
    });
    writeFileSync(join(paths.ebookDir, "Second.epub"), "x");

    const res = await call("/books/remove", "POST", {
      bookIds: [first.id, second.id],
    });
    expect(res.status).toBe(500);
    expect((await call(`/books/${second.id}`)).status).toBe(404);
    expect(existsSync(join(paths.ebookDir, "Second.epub"))).toBe(false);
    expect((await call(`/books/${first.id}`)).body.files).toHaveLength(1);
    expect(await titles()).toEqual(["First"]);
  });

  it("requires sign-in", async () => {
    const { request } = createTestApp();
    const res = await request("/api/v1/books/remove", {
      method: "POST",
      body: { bookIds: ["x"] },
    });
    expect(res.status).toBe(401);
  });
});

describe("OpenAPI", () => {
  it("documents the catalogue routes", async () => {
    const { request } = createTestApp();
    const res = await request("/api/v1/openapi.json");
    expect(res.status).toBe(200);
    const { paths } = await res.json();
    expect(Object.keys(paths)).toEqual(
      expect.arrayContaining([
        "/api/v1/books/{id}/cover",
        "/api/v1/books/{id}/copies/{copyId}",
        "/api/v1/locations/{id}",
      ]),
    );
  });
});

async function uploadCover(
  app: ReturnType<typeof createTestApp>["app"],
  token: string,
  bookId: string,
  file?: Blob,
) {
  const image =
    file ??
    new Blob([
      new Uint8Array(
        await sharp({
          create: {
            width: 600,
            height: 900,
            channels: 3,
            background: "#6e2f2a",
          },
        })
          .png()
          .toBuffer(),
      ),
    ]);
  const form = new FormData();
  form.set("file", image, "cover.png");
  return app.request(`/api/v1/books/${bookId}/cover`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
}
