import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { book, bookFile, readingProgress } from "../../db/schema.ts";
import { bareBook } from "../../test/books.ts";
import { setup } from "./test-setup.ts";

describe("books", () => {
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

  it("lists the languages of all books with their numbers", async () => {
    const { call, addBook } = await setup();
    await addBook({ title: "Dune", language: "en" });
    await addBook({ title: "Effi Briest", language: "de" });
    await addBook({ title: "Untitled" });
    await call("/books", "POST", {
      title: "Der Schwarm",
      language: "de",
      wantToRead: true,
    });
    expect((await call("/books/languages")).body.items).toEqual([
      { code: "de", bookCount: 2 },
      { code: "en", bookCount: 1 },
    ]);
  });

  it("answers each book's language and ISBNs, and filters those that miss a cover or an ISBN", async () => {
    const { db, call, addBook, titles } = await setup();
    const giveCover = (id: string) =>
      db.update(book).set({ coverPath: "a.jpg" }).where(eq(book.id, id)).run();
    const isbns = ["9783257229530", "9783257073690"];
    const emma = await addBook({ title: "Emma", language: "en", isbns });
    await addBook({ title: "Momo" });
    giveCover(emma.id);

    const { items } = (await call("/books?sort=title")).body;
    expect(items).toMatchObject([
      { title: "Emma", language: "en", isbns: [...isbns].sort() },
      { title: "Momo", language: null, isbns: [] },
    ]);
    const dune = await addBook({ title: "Dune", isbns: ["9780441172719"] });
    expect(await titles("missing=cover&sort=title")).toEqual(["Dune", "Momo"]);
    expect(await titles("missing=isbn")).toEqual(["Momo"]);
    giveCover(dune.id);
    expect(await titles("missing=cover")).toEqual(["Momo"]);
    expect((await call("/books?missing=title")).status).toBe(400);
  });

  it("ends a cover's address with its tone, in the list and in suggestions", async () => {
    const { db, call, addBook } = await setup();
    const { id } = await addBook({ title: "Dune" });
    const thumbnails = async () => {
      const found = [
        await call("/books"),
        await call("/books/suggestions?q=Dnue"),
      ];
      return found.map(({ body }) => body.items[0].thumbnailUrl);
    };
    const bare = `/api/v1/books/${id}/cover?size=thumb&v=a.jpg`;
    db.update(book).set({ coverPath: "a.jpg" }).run();
    expect(await thumbnails()).toEqual([bare, bare]);
    db.update(book).set({ coverTone: "#d4321f" }).run();
    const toned = `${bare}&c=d4321f`;
    expect(await thumbnails()).toEqual([toned, toned]);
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
    expect(
      Object.fromEntries(
        items.map((b: { title: string; hasLentCopy: boolean }) => [
          b.title,
          b.hasLentCopy,
        ]),
      ),
    ).toEqual({
      Both: true,
      "File only": false,
      Lent: true,
      Returned: false,
      Shelved: false,
    });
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

  it("counts the filters' values without the books that are about to go", async () => {
    const { addBook, read, call } = await setup();
    const [a, b] = [
      await addBook({ title: "A" }),
      await addBook({ title: "B" }),
    ];
    await addBook({ title: "C" });
    read(a.id, "read");

    const { body } = await call(`/books/facets?without=${a.id},${b.id},gone`);
    expect(body.format).toEqual({
      any: 1,
      options: [{ value: "print", count: 1 }],
    });
    expect(body.reading).toEqual({
      any: 1,
      options: [{ value: "none", count: 1 }],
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
      known: 3,
      locations: 2,
      lentOut: 1,
    });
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
});
