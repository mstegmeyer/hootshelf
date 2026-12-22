import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bookFile,
  contact,
  copy,
  loan,
  reading,
  readingProgress,
  user,
} from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { recordedResponse } from "../metadata/fixtures/recorded.ts";
import { deleteBookIfUnreferenced } from "./service.ts";
import { guessSortKey } from "./sort-key.ts";

type Book = {
  id: string;
  duration: number | null;
  copies: { id: string; location: { path: string[] } | null }[];
};

async function setup(env: Record<string, string> = {}) {
  const app = createTestApp(env);
  const token = await app.setupAdmin();
  const userId = app.db.select({ id: user.id }).from(user).get()?.id ?? "";
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return { status: res.status, body: await res.json() };
  };
  const addBook = async (input: Record<string, unknown>) => {
    const res = await call("/books", "POST", { copy: {}, ...input });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body as Book;
  };
  const titles = async (query = "") =>
    (await call(`/books?${query}`)).body.items.map(
      (b: { title: string }) => b.title,
    );
  const lend = (bookId: string, copyId: string, endedOn?: string) => {
    const lena = app.db
      .insert(contact)
      .values({ name: "Lena K." })
      .returning()
      .get();
    app.db
      .insert(loan)
      .values({
        direction: "lent",
        bookId,
        copyId,
        contactId: lena.id,
        startedOn: "2026-10-02",
        endedOn,
      })
      .run();
  };
  const read = (bookId: string, status: "want" | "reading" | "read") =>
    app.db.insert(reading).values({ userId, bookId, status }).returning().get();
  return { ...app, token, call, addBook, titles, lend, read };
}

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

  it("lists only owned books", async () => {
    const { call, addBook, titles } = await setup();
    await addBook({ title: "Owned" });
    await call("/books", "POST", { title: "Not owned", wantToRead: true });
    expect(await titles()).toEqual(["Owned"]);
  });

  it("searches title, authors and ISBN", async () => {
    const { addBook, titles } = await setup();
    await addBook({ title: "Dune", authors: ["Frank Herbert"] });
    await addBook({
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
      isbns: ["9780156001311"],
    });
    await addBook({ title: "100% Pure", authors: [] });

    expect(await titles("q=dun")).toEqual(["Dune"]);
    expect(await titles("q=eco")).toEqual(["The Name of the Rose"]);
    expect(await titles("q=600131")).toEqual(["The Name of the Rose"]);
    expect(await titles("q=0-15-600131-4")).toEqual(["The Name of the Rose"]);
    expect(await titles("q=%25")).toEqual(["100% Pure"]);
    expect(await titles("q=nothing")).toEqual([]);
  });

  it("suggests close books for a search with a typo", async () => {
    const { call, addBook } = await setup();
    const potter = await addBook({
      title: "Harry Potter and the Sorcerer's Stone",
      authors: ["J. K. Rowling"],
    });
    await addBook({ title: "Harry Potter and the Chamber of Secrets" });
    await addBook({ title: "Der Schwarm", authors: ["Frank Schätzing"] });
    await addBook({ title: "Dune", authors: ["Frank Herbert"] });
    await call("/books", "POST", { title: "Hary Poter", wantToRead: true });
    const suggested = async (q: string) => {
      const res = await call(`/books/suggestions?q=${encodeURIComponent(q)}`);
      expect(res.status).toBe(200);
      return res.body.items.map((b: { title: string }) => b.title);
    };

    expect(await suggested("harry poter rowling")).toEqual([
      "Harry Potter and the Sorcerer's Stone",
    ]);
    // Ties go by title; a book only wanted, not owned, is never suggested.
    expect(await suggested("harry poter")).toEqual([
      "Harry Potter and the Chamber of Secrets",
      "Harry Potter and the Sorcerer's Stone",
    ]);
    expect(await suggested("schatzimg")).toEqual(["Der Schwarm"]);
    expect(await suggested("cryptonomicon")).toEqual([]);
    expect(await suggested("")).toEqual([]);
    // What the search itself finds is left out.
    expect(await suggested("dune")).toEqual([]);
    expect(await suggested("frank")).toEqual([]);

    const item = (await call("/books/suggestions?q=sorcerr")).body.items[0];
    expect(item).toMatchObject({
      id: potter.id,
      authors: ["J. K. Rowling"],
      copyCount: 1,
      availability: "shelf",
    });
  });

  it("suggests at most five books", async () => {
    const { call, addBook } = await setup();
    for (const n of [1, 2, 3, 4, 5, 6]) {
      await addBook({ title: `Volume ${n} of Discworld` });
    }
    const res = await call("/books/suggestions?q=diskworld");
    expect(res.body.items).toHaveLength(5);
  });

  it("filters by location including the locations inside", async () => {
    const { call, addBook, titles } = await setup();
    const home = (await call("/locations", "POST", { name: "Home" })).body;
    const shelf = (
      await call("/locations", "POST", { name: "Shelf", parentId: home.id })
    ).body;
    const lake = (await call("/locations", "POST", { name: "Lake" })).body;
    await addBook({ title: "On shelf", copy: { locationId: shelf.id } });
    await addBook({ title: "At home", copy: { locationId: home.id } });
    await addBook({ title: "At the lake", copy: { locationId: lake.id } });

    expect(await titles(`locationId=${home.id}&sort=title`)).toEqual([
      "At home",
      "On shelf",
    ]);
    expect(await titles(`locationId=${shelf.id}`)).toEqual(["On shelf"]);
  });

  it("filters by availability as each book's availability says", async () => {
    const { db, addBook, call, titles, lend } = await setup();
    await addBook({ title: "Shelved" });
    const lent = await addBook({ title: "Lent" });
    lend(lent.id, lent.copies[0]?.id ?? "");
    const both = await addBook({ title: "Both" });
    await call(`/books/${both.id}/copies`, "POST", {});
    lend(both.id, both.copies[0]?.id ?? "");
    const returned = await addBook({ title: "Returned" });
    lend(returned.id, returned.copies[0]?.id ?? "", "2026-10-10");
    const fileOnly = bareBook(db, { title: "File only" });
    db.insert(bookFile)
      .values({
        bookId: fileOnly,
        format: "pdf",
        path: "File only.pdf",
        size: 1,
        sha256: "file-only",
        uploadSha256: "file-only",
      })
      .run();

    expect(await titles("availability=shelf&sort=title")).toEqual([
      "Both",
      "File only",
      "Returned",
      "Shelved",
    ]);
    expect(await titles("availability=lent&sort=title")).toEqual(["Lent"]);
    const all = (await call("/books?sort=title")).body.items;
    for (const availability of ["shelf", "lent"]) {
      expect(await titles(`availability=${availability}&sort=title`)).toEqual(
        all
          .filter(
            (b: { availability: string }) => b.availability === availability,
          )
          .map((b: { title: string }) => b.title),
      );
    }

    const items = (await call("/books?sort=title")).body.items;
    expect(
      items.find((b: { title: string }) => b.title === "Lent"),
    ).toMatchObject({ availability: "lent", lentTo: "Lena K.", copyCount: 1 });
    expect(
      items.find((b: { title: string }) => b.title === "Both"),
    ).toMatchObject({ availability: "shelf", lentTo: null, copyCount: 2 });
  });

  it("counts each filter's values with the other filters applied", async () => {
    const { call, addBook, read } = await setup();
    const home = (await call("/locations", "POST", { name: "Home" })).body;
    const shelf = (
      await call("/locations", "POST", { name: "Shelf", parentId: home.id })
    ).body;
    const genres = (await call("/genres")).body.items;
    const [first, second] = [genres[0].id, genres[1].id];
    const a = await addBook({
      title: "A",
      genreId: first,
      copy: { locationId: shelf.id },
    });
    await addBook({
      title: "B",
      genreId: second,
      copy: { locationId: home.id },
    });
    await addBook({ title: "C" });
    read(a.id, "read");

    const facets = async (query = "") =>
      (await call(`/books/facets?${query}`)).body;
    const counts = (facet: { options: { value: string; count: number }[] }) =>
      Object.fromEntries(facet.options.map((o) => [o.value, o.count]));

    const all = await facets();
    expect(all.location.any).toBe(3);
    expect(counts(all.location)).toEqual({
      [home.id]: 2,
      [shelf.id]: 1,
      none: 1,
    });
    expect(counts(all.genre)).toEqual({ [first]: 1, [second]: 1, none: 1 });
    expect(counts(all.format)).toEqual({ print: 3 });
    expect(counts(all.reading)).toEqual({ read: 1, none: 2 });
    expect(counts(all.series)).toEqual({});

    const onShelf = await facets(`locationId=${shelf.id}`);
    // A filter's own counts ignore it; the others' do not.
    expect(counts(onShelf.location)).toEqual(counts(all.location));
    expect(onShelf.genre).toEqual({
      any: 1,
      options: [{ value: first, count: 1 }],
    });

    const unplaced = (await call("/books?locationId=none")).body.items;
    expect(unplaced.map((b: { title: string }) => b.title)).toEqual(["C"]);
    expect(counts((await facets("q=a&reading=read")).location)).toEqual({
      [home.id]: 1,
      [shelf.id]: 1,
    });
  });

  it("filters by the current user's reading status and shows progress", async () => {
    const { db, addBook, titles, read, call } = await setup();
    const want = await addBook({ title: "Want" });
    read(want.id, "want");
    const current = await addBook({ title: "Reading", pageCount: 200 });
    const session = read(current.id, "reading");
    db.insert(readingProgress)
      .values([
        { readingId: session.id, date: "2026-11-01", page: 40 },
        { readingId: session.id, date: "2026-11-02", page: 81 },
      ])
      .run();
    const reread = await addBook({ title: "Read" });
    read(reread.id, "reading");
    await new Promise((resolve) => setTimeout(resolve, 2));
    read(reread.id, "read");
    await addBook({ title: "None" });

    expect(await titles("reading=want")).toEqual(["Want"]);
    expect(await titles("reading=reading")).toEqual(["Reading"]);
    expect(await titles("reading=read")).toEqual(["Read"]);
    expect(await titles("reading=abandoned")).toEqual([]);
    expect(await titles("reading=none")).toEqual(["None"]);

    const [item] = (await call("/books?reading=reading")).body.items;
    expect(item.reading).toEqual({ status: "reading", progress: 41 });
  });

  it("sorts by recently added, title and author", async () => {
    const { addBook, titles } = await setup();
    for (const [title, author] of [
      ["middlemarch", "George Eliot"],
      ["Dune", "Frank Herbert"],
      ["Anonymous tales", undefined],
      ["Momo", "Michael Ende"],
    ]) {
      await addBook({ title, authors: author ? [author] : [] });
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    expect(await titles()).toEqual([
      "Momo",
      "Anonymous tales",
      "Dune",
      "middlemarch",
    ]);
    expect(await titles("sort=title")).toEqual([
      "Anonymous tales",
      "Dune",
      "middlemarch",
      "Momo",
    ]);
    expect(await titles("sort=author")).toEqual([
      "middlemarch",
      "Momo",
      "Dune",
      "Anonymous tales",
    ]);
  });

  it("sorts by author surname, then title, with authorless books last", async () => {
    const { addBook, titles } = await setup();
    for (const [title, author] of [
      ["Untitled", undefined],
      ["The Name of the Rose", "Umberto Eco"],
      ["Foucault's Pendulum", "umberto eco"],
      ["Wizard of Earthsea", "Ursula K. Le Guin"],
      ["Symphonies", "Ludwig van Beethoven"],
      ["Rome", "Cicero"],
      ["Akira", "Katsuhiro Otomo"],
    ]) {
      await addBook({ title, authors: author ? [author] : [] });
    }
    expect(await titles("sort=author")).toEqual([
      "Rome",
      "Foucault's Pendulum",
      "The Name of the Rose",
      "Wizard of Earthsea",
      "Akira",
      "Symphonies",
      "Untitled",
    ]);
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

  it("pages through the library with a cursor in every sort", async () => {
    const { addBook, call } = await setup();
    const all: string[] = [];
    for (let i = 0; i < 7; i++) {
      const title = `Book ${i}`;
      all.push(title);
      const author = i % 2 ? "Same" : `Author ${i}`;
      await addBook({ title, authors: i % 3 ? [author] : [] });
    }
    for (const sort of ["added", "title", "author"]) {
      const seen: string[] = [];
      let cursor = "";
      do {
        const { body } = await call(
          `/books?sort=${sort}&limit=3${cursor ? `&cursor=${cursor}` : ""}`,
        );
        expect(body.items.length).toBeLessThanOrEqual(3);
        expect(body.total).toBe(7);
        seen.push(...body.items.map((b: { title: string }) => b.title));
        cursor = body.nextCursor ?? "";
      } while (cursor);
      expect([...seen].sort()).toEqual(all);
      expect(new Set(seen).size).toBe(7);
    }
  });

  it("summarises the library", async () => {
    const { call, addBook, lend } = await setup();
    const home = (await call("/locations", "POST", { name: "Home" })).body;
    await call("/locations", "POST", { name: "Room", parentId: home.id });
    await call("/locations", "POST", { name: "Lake house" });
    const dune = await addBook({ title: "Dune" });
    lend(dune.id, dune.copies[0]?.id ?? "");
    await addBook({ title: "Momo" });
    await call("/books", "POST", { title: "Not owned", wantToRead: true });

    expect((await call("/books/summary")).body).toEqual({
      books: 2,
      locations: 2,
      lentOut: 1,
    });
  });

  it("shows copies with their location and active loan", async () => {
    const { call, addBook, lend } = await setup();
    const home = (await call("/locations", "POST", { name: "Home" })).body;
    const shelf = (
      await call("/locations", "POST", { name: "Shelf A", parentId: home.id })
    ).body;
    const book = await addBook({
      title: "Dune",
      copy: { locationId: shelf.id },
    });
    lend(book.id, book.copies[0]?.id ?? "");

    const { body } = await call(`/books/${book.id}`);
    expect(body.copies).toEqual([
      {
        id: book.copies[0]?.id,
        format: null,
        note: null,
        location: { id: shelf.id, path: ["Home", "Shelf A"] },
        loan: { contactName: "Lena K.", startedOn: "2026-10-02" },
      },
    ]);
  });

  it("moves and edits a copy", async () => {
    const { call, addBook } = await setup();
    const shelf = (await call("/locations", "POST", { name: "Shelf" })).body;
    const book = await addBook({ title: "Dune" });
    const copyId = book.copies[0]?.id;

    const res = await call(`/books/${book.id}/copies/${copyId}`, "PATCH", {
      locationId: shelf.id,
      format: "hardcover",
      note: "Signed",
    });
    expect(res.status).toBe(200);
    expect(res.body.copies[0]).toMatchObject({
      format: "hardcover",
      note: "Signed",
      location: { path: ["Shelf"] },
    });

    const unknown = await call(`/books/${book.id}/copies/${copyId}`, "PATCH", {
      locationId: "missing",
    });
    expect(unknown.status).toBe(400);
  });
});

describe("removing copies", () => {
  it("refuses to remove a lent copy", async () => {
    const { call, addBook, lend } = await setup();
    const book = await addBook({ title: "Dune" });
    lend(book.id, book.copies[0]?.id ?? "");
    const res = await call(
      `/books/${book.id}/copies/${book.copies[0]?.id}`,
      "DELETE",
    );
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: "copy_lent" } });
  });

  it("deletes the book with its last copy when nothing else refers to it", async () => {
    const { call, addBook } = await setup();
    const book = await addBook({ title: "Dune", isbns: ["9780156001311"] });
    await call(`/books/${book.id}/copies`, "POST", {});
    const copies = (await call(`/books/${book.id}`)).body.copies;

    const first = await call(
      `/books/${book.id}/copies/${copies[0].id}`,
      "DELETE",
    );
    expect(first.body).toEqual({ bookKept: true, bookInLibrary: true });
    const last = await call(
      `/books/${book.id}/copies/${copies[1].id}`,
      "DELETE",
    );
    expect(last.body).toEqual({ bookKept: false, bookInLibrary: false });
    expect((await call(`/books/${book.id}`)).status).toBe(404);
    // The ISBN is free again.
    await addBook({ title: "Dune", isbns: ["9780156001311"] });
  });

  it("keeps the book when someone has a reading record for it", async () => {
    const { call, addBook, read, titles } = await setup();
    const book = await addBook({ title: "Dune" });
    read(book.id, "read");
    const res = await call(
      `/books/${book.id}/copies/${book.copies[0]?.id}`,
      "DELETE",
    );
    expect(res.body).toEqual({ bookKept: true, bookInLibrary: false });
    expect((await call(`/books/${book.id}`)).status).toBe(200);
    expect(await titles()).toEqual([]);
  });

  it("keeps the book when it has a loan record", async () => {
    const { db, paths, addBook } = await setup();
    const book = await addBook({ title: "Dune" });
    const lena = db.insert(contact).values({ name: "Lena" }).returning().get();
    db.insert(loan)
      .values({
        direction: "borrowed",
        bookId: book.id,
        contactId: lena.id,
        startedOn: "2026-10-02",
      })
      .run();
    expect(await deleteBookIfUnreferenced(db, paths, book.id)).toEqual({
      kept: true,
      inLibrary: true,
    });
  });

  it("deletes a book without references and its cover files", async () => {
    const { app, db, paths, call, token } = await setup();
    const book = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body;
    expect((await uploadCover(app, token, book.id)).status).toBe(200);
    db.delete(copy).run();
    const covers = paths.coversDir;
    expect(readdirSync(covers)).toHaveLength(2);

    expect(await deleteBookIfUnreferenced(db, paths, book.id)).toEqual({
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
    expect(existsSync(join(covers, body.coverUrl.split("v=")[1]))).toBe(false);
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
    expect(res.body).toMatchObject({ error: { code: "cover_not_found" } });
    expect(fetch).not.toHaveBeenCalled();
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

  it("rejects cursors reused across different library sorts with 400", async () => {
    const { call, addBook } = await setup();
    await addBook({ title: "Alpha", copy: {} });
    await addBook({ title: "Beta", copy: {} });
    const added = await call("/books?sort=added&limit=1");
    expect(added.status).toBe(200);
    const cursor = added.body.nextCursor as string;
    expect(cursor).toBeTruthy();

    const asTitle = await call(
      `/books?sort=title&limit=1&cursor=${encodeURIComponent(cursor)}`,
    );
    expect(asTitle.status).toBe(400);
    expect(asTitle.body.error.code).toBe("bad_request");

    const asAuthor = await call(
      `/books?sort=author&limit=1&cursor=${encodeURIComponent(cursor)}`,
    );
    expect(asAuthor.status).toBe(400);
    expect(asAuthor.body.error.code).toBe("bad_request");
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
  async function shelves() {
    const app = await setup();
    const place = async (name: string, parentId?: string) =>
      (await app.call("/locations", "POST", { name, parentId })).body as {
        id: string;
      };
    const home = await place("Home");
    const shelf = await place("Shelf", home.id);
    const study = await place("Study");
    const where = async (id: string) =>
      ((await app.call(`/books/${id}`)).body as Book).copies.map(
        (c) => c.location?.path.join(" / ") ?? null,
      );
    return { ...app, home, shelf, study, where };
  }

  it("moves every copy of the books, lent ones too", async () => {
    const { call, addBook, lend, study, shelf, home, where } = await shelves();
    const one = await addBook({ title: "One", copy: { locationId: shelf.id } });
    await call(`/books/${one.id}/copies`, "POST", { locationId: home.id });
    const two = await addBook({ title: "Two", copy: {} });
    lend(two.id, two.copies[0]?.id ?? "");

    const res = await call("/books/move-copies", "POST", {
      bookIds: [one.id, two.id, one.id],
      to: study.id,
    });
    expect(res).toEqual({ status: 200, body: { moved: 3, skipped: [] } });
    expect(await where(one.id)).toEqual(["Study", "Study"]);
    expect(await where(two.id)).toEqual(["Study"]);

    const cleared = await call("/books/move-copies", "POST", {
      bookIds: [two.id],
      to: null,
    });
    expect(cleared.body).toEqual({ moved: 1, skipped: [] });
    expect(await where(two.id)).toEqual([null]);
  });

  it("moves only the copies in `from` or inside it and skips the rest", async () => {
    const { db, call, addBook, study, shelf, home, where } = await shelves();
    const both = await addBook({
      title: "Both",
      copy: { locationId: shelf.id },
    });
    await call(`/books/${both.id}/copies`, "POST", {});
    const elsewhere = await addBook({ title: "Elsewhere", copy: {} });
    const ebookOnly = bareBook(db, { title: "E-book only" });
    db.insert(bookFile)
      .values({
        bookId: ebookOnly,
        format: "epub",
        path: "E-book only.epub",
        size: 1,
        sha256: "ebook-only",
        uploadSha256: "ebook-only",
      })
      .run();

    const res = await call("/books/move-copies", "POST", {
      bookIds: [both.id, elsewhere.id, ebookOnly],
      from: home.id,
      to: study.id,
    });
    expect(res.body).toEqual({
      moved: 1,
      skipped: [elsewhere.id, ebookOnly],
    });
    expect(await where(both.id)).toEqual(["Study", null]);
    expect(await where(elsewhere.id)).toEqual([null]);

    const all = await call("/books/move-copies", "POST", {
      bookIds: [ebookOnly],
      to: study.id,
    });
    expect(all.body).toEqual({ moved: 0, skipped: [ebookOnly] });
  });

  it("answers 404 for an unknown book or location and moves nothing", async () => {
    const { call, addBook, study, shelf, where } = await shelves();
    const one = await addBook({ title: "One", copy: { locationId: shelf.id } });
    for (const body of [
      { bookIds: [one.id, "nope"], to: study.id },
      { bookIds: [one.id], to: "nope" },
      { bookIds: [one.id], from: "nope", to: study.id },
    ]) {
      const res = await call("/books/move-copies", "POST", body);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ error: { code: "not_found" } });
    }
    expect(await where(one.id)).toEqual(["Home / Shelf"]);
    const empty = await call("/books/move-copies", "POST", {
      bookIds: [],
      to: null,
    });
    expect(empty.status).toBe(400);
  });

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
    expect(res).toEqual({ status: 200, body: { changed: 1 } });
    expect(await titles(`genre=${crime.id}&sort=title`)).toEqual([
      "One",
      "Two",
    ]);

    const cleared = await call("/books/genre", "POST", {
      bookIds: [two.id],
      genreId: null,
    });
    expect(cleared.body).toEqual({ changed: 1 });
    expect(await titles("genre=none&sort=title")).toEqual(["Three", "Two"]);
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
      fileIds: [],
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
      fileIds: [],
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
