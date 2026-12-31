import { gunzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { book, bookFile, contact, copy, loan } from "../../db/schema.ts";
import { bareBook } from "../../test/books.ts";
import { withFolded } from "./fold.ts";
import { shelves as household } from "./test-setup.ts";

type Shelves = {
  books: { id: string; title: string }[];
  copies: {
    id: string;
    bookId: string;
    locationId: string | null;
    lent: { loanId: string; name: string; dueOn: string | null } | null;
  }[];
  files: { id: string; bookId: string; format: string; createdAt: number }[];
};

type LibraryItem = {
  id: string;
  lentTo: string | null;
  copyIds: string[];
  files: { id: string; createdAt: number }[];
};

type Loan = {
  id: string;
  dueOn: string | null;
  copy: { id: string; locationPath: string[] };
  contact: { name: string };
};

async function setup() {
  const app = await household();
  const shelves = async (query = "", token = app.token) => {
    const res = await app.request(`/api/v1/books/shelves?${query}`, { token });
    expect(res.status).toBe(200);
    return (await res.json()) as Shelves;
  };
  const titles = async (query = "", token?: string) =>
    (await shelves(query, token)).books.map((b) => b.title);
  const addFile = (bookId: string, format: "epub" | "pdf" | "audio") =>
    app.db
      .insert(bookFile)
      .values({
        bookId,
        format,
        path: `${bookId}.${format}`,
        size: 1,
        sha256: `${bookId}.${format}`,
        uploadSha256: `${bookId}.${format}`,
      })
      .returning()
      .get();
  const signInMember = async () => {
    await app.call("/users", "POST", {
      name: "Ben",
      email: "ben@example.com",
      password: "password123",
    });
    const { token } = await app.signIn("ben@example.com", "password123");
    if (!token) throw new Error("Ben could not sign in");
    return token;
  };
  return { ...app, shelves, titles, addFile, signInMember };
}

describe("the shelves", () => {
  it("name a book once, with every copy and its place", async () => {
    const { db, call, addBook, shelves, shelf, study } = await setup();
    const dune = await addBook({
      title: "Dune",
      authors: ["Frank Herbert"],
      pageCount: 896,
      copy: { locationId: shelf.id },
    });
    await call(`/books/${dune.id}/copies`, "POST", { locationId: study.id });
    await call(`/books/${dune.id}/copies`, "POST", {});
    db.update(book).set({ coverPath: "a.jpg", coverTone: "#d4321f" }).run();
    const ids = ((await call(`/books/${dune.id}`)).body as typeof dune).copies;

    expect(await shelves()).toEqual({
      books: [
        {
          id: dune.id,
          title: "Dune",
          authors: ["Frank Herbert"],
          pageCount: 896,
          duration: null,
          thumbnailUrl: `/api/v1/books/${dune.id}/cover?size=thumb&v=a.jpg&c=d4321f`,
        },
      ],
      copies: [shelf.id, study.id, null].map((locationId, i) => ({
        id: ids[i]?.id,
        bookId: dune.id,
        locationId,
        lent: null,
      })),
      files: [],
    });
  });

  it("tell a lent copy's place, who has it and the day it is due", async () => {
    const { call, addBook, lend, shelves, shelf, study } = await setup();
    const dune = await addBook({
      title: "Dune",
      copy: { locationId: shelf.id },
    });
    const { copies } = (
      await call(`/books/${dune.id}/copies`, "POST", { locationId: study.id })
    ).body as typeof dune;
    const [lent, returned] = copies.map((c) => c.id);
    lend(dune.id, returned ?? "", "2026-10-10");
    const { id: loanId } = (
      await call("/loans/lent", "POST", {
        copyId: lent,
        contact: { name: "Lena" },
        startedOn: "2026-11-01",
        dueOn: "2026-12-01",
      })
    ).body;

    const copyOf = async (id = "") =>
      (await shelves()).copies.find((c) => c.id === id);
    expect(await copyOf(lent)).toEqual({
      id: lent,
      bookId: dune.id,
      locationId: shelf.id,
      lent: { loanId, name: "Lena", dueOn: "2026-12-01" },
    });
    expect(await copyOf(returned)).toMatchObject({ lent: null });

    await call(`/loans/${loanId}`, "PATCH", { dueOn: null });
    expect(await copyOf(lent)).toMatchObject({
      lent: { loanId, name: "Lena", dueOn: null },
    });
  });

  it("list each file of a book, and no book that is borrowed or only wanted", async () => {
    const { db, call, addBook, addFile, shelves } = await setup();
    const emma = bareBook(db, { title: "Emma" });
    const [pdf, epub] = [addFile(emma, "pdf"), addFile(emma, "epub")];
    await addBook({
      title: "Borrowed",
      copy: undefined,
      borrowedFrom: { name: "Marta" },
      borrowedOn: "2026-10-01",
    });
    await call("/books", "POST", { title: "Wanted", wantToRead: true });

    const { books, copies, files } = await shelves();
    expect(books.map((b) => b.title)).toEqual(["Emma"]);
    expect(copies).toEqual([]);
    expect(files).toEqual(
      [epub, pdf].map(({ id, format, createdAt }) => ({
        id,
        bookId: emma,
        format,
        createdAt,
      })),
    );
  });

  it("take the filters of the Library and keep a found book's other copies and files", async () => {
    const { call, addBook, addFile, shelves, titles, home, shelf, study } =
      await setup();
    const dune = await addBook({
      title: "Dune",
      copy: { locationId: shelf.id },
    });
    await call(`/books/${dune.id}/copies`, "POST", { locationId: study.id });
    const file = addFile(dune.id, "epub");
    const emma = await addBook({
      title: "Emma",
      copy: { locationId: study.id },
    });
    addFile(emma.id, "epub");

    const { books, copies, files } = await shelves(`locationId=${home.id}`);
    expect(books.map((b) => b.title)).toEqual(["Dune"]);
    expect(copies.map((c) => [c.bookId, c.locationId])).toEqual([
      [dune.id, shelf.id],
      [dune.id, study.id],
    ]);
    expect(files.map((f) => f.id)).toEqual([file.id]);
    expect(await titles("q=emm")).toEqual(["Emma"]);
    expect(await shelves("q=nothing")).toEqual({
      books: [],
      copies: [],
      files: [],
    });
    const wrong = await call("/books/shelves?sort=place");
    expect(wrong.status).toBe(400);
  });

  it("sort and filter the books as the Library does", async () => {
    const app = await setup();
    const { id: seriesId } = (
      await app.call("/series", "POST", { name: "Mixed" })
    ).body;
    const genreId = (await app.call("/genres")).body.items[0].id;
    const books: Awaited<ReturnType<typeof app.addBook>>[] = [];
    for (const [title, author, seriesPosition] of [
      ["Momo", "Michael Ende", 2],
      ["Dune", "Frank Herbert", 3],
      ["Anonymous tales", undefined, 1],
    ] as const) {
      const authors = author ? [author] : [];
      const added = { title, authors, seriesId, seriesPosition };
      books.push(await app.addBook(added));
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    expect(await app.titles("sort=author")).toEqual([
      "Momo",
      "Dune",
      "Anonymous tales",
    ]);
    const listed = async (query: string) =>
      (await app.call(`/books?${query}`)).body.items.map(
        (b: { title: string }) => b.title,
      );
    for (const query of [
      "",
      "sort=added",
      "sort=title",
      "sort=author",
      `series=${seriesId}`,
    ]) {
      expect(await app.titles(query), query).toEqual(await listed(query));
    }

    const [momo, dune, tales] = books.map(({ id, copies }) => ({
      id,
      copyId: copies[0]?.id ?? "",
    }));
    if (!momo || !dune || !tales) throw new Error("The books are missing");
    const place = { locationId: app.study.id };
    await app.call(`/books/${dune.id}/copies`, "POST", place);
    app.lend(dune.id, dune.copyId);
    app.lend(tales.id, tales.copyId);
    await app.call(`/books/${momo.id}/copies/${momo.copyId}`, "PATCH", place);
    await app.call(`/books/${momo.id}`, "PATCH", {
      genreId,
      isbns: ["9783522202107"],
    });
    app.db
      .update(book)
      .set({ coverPath: "a.jpg" })
      .where(eq(book.id, momo.id))
      .run();
    app.addFile(bareBook(app.db, { title: "Emma" }), "epub");
    app.addFile(momo.id, "audio");
    for (const [query, expected] of [
      ["availability=shelf", ["Emma", "Dune", "Momo"]],
      ["availability=lent", ["Anonymous tales"]],
      ["format=print", ["Anonymous tales", "Dune", "Momo"]],
      ["format=ebook", ["Emma"]],
      ["format=audiobook", ["Momo"]],
      ["missing=cover", ["Emma", "Anonymous tales", "Dune"]],
      ["missing=isbn", ["Emma", "Anonymous tales", "Dune"]],
      [`genre=${genreId}`, ["Momo"]],
      ["genre=none", ["Emma", "Anonymous tales", "Dune"]],
      ["locationId=none", ["Anonymous tales", "Dune"]],
    ] as const) {
      expect(await listed(query), query).toEqual(expected);
      expect(await app.titles(query), query).toEqual(expected);
    }
  });

  it("tell a member what the Library tells them, and filter by their own reading", async () => {
    const app = await setup();
    const { addBook, addFile, call, read, request, shelves, titles } = app;
    const dune = await addBook({
      title: "Dune",
      copy: { locationId: app.shelf.id },
    });
    const emma = await addBook({ title: "Emma" });
    const momo = await addBook({ title: "Momo" });
    addFile(emma.id, "audio");
    for (const [lent, name, dueOn] of [
      [dune, "Lena", "2026-12-01"],
      [momo, "Tom", null],
    ] as const) {
      await call("/loans/lent", "POST", {
        copyId: lent.copies[0]?.id,
        contact: { name },
        startedOn: "2026-11-01",
        dueOn,
      });
    }
    read(dune.id, "want");
    const ben = await app.signInMember();

    const { books, copies, files } = await shelves("", ben);
    expect(await shelves()).toEqual({ books, copies, files });
    const itemsForBen = async <Item>(path: string) => {
      const res = await request(`/api/v1${path}`, { token: ben });
      return ((await res.json()) as { items: Item[] }).items;
    };
    const items = await itemsForBen<LibraryItem>("/books");
    expect(
      items.map(({ id, lentTo, copyIds, files }) => ({
        id,
        lentTo,
        copyIds,
        files,
      })),
    ).toEqual(
      books.map(({ id }) => ({
        id,
        lentTo: copies.find((c) => c.bookId === id)?.lent?.name ?? null,
        copyIds: copies.filter((c) => c.bookId === id).map((c) => c.id),
        files: files
          .filter((f) => f.bookId === id)
          .map((f) => ({ id: f.id, createdAt: f.createdAt })),
      })),
    );
    expect(items.map((b) => b.lentTo).sort()).toEqual(["Lena", "Tom", null]);

    const loans = await itemsForBen<Loan>("/loans/lent");
    const places = await itemsForBen<{ id: string; path: string[] }>(
      "/locations",
    );
    expect(loans).toHaveLength(2);
    expect(
      new Map(
        copies.flatMap(({ id, locationId, lent }) => {
          const path = places.find((p) => p.id === locationId)?.path ?? [];
          return lent ? [[id, { ...lent, path }]] : [];
        }),
      ),
    ).toEqual(
      new Map(
        loans.map(({ id, dueOn, copy, contact }) => [
          copy.id,
          {
            loanId: id,
            name: contact.name,
            dueOn,
            path: copy.locationPath,
          },
        ]),
      ),
    );
    expect(await titles("reading=want")).toEqual(["Dune"]);
    expect(await titles("reading=want", ben)).toEqual([]);
    expect(await titles("reading=none&sort=title", ben)).toEqual([
      "Dune",
      "Emma",
      "Momo",
    ]);
  });

  it("answer 3000 books with 3500 copies at once, compressed", async () => {
    const { db, request, token, shelf, study } = await setup();
    const lena = db.insert(contact).values({ name: "Lena" }).returning().get();
    const bookIds = Array.from({ length: 3000 }, (_, i) => `book-${i}`);
    const copies = [...bookIds, ...bookIds.slice(0, 500)].map((bookId, i) => ({
      id: `copy-${i}`,
      bookId,
      locationId: [shelf.id, study.id, null][i % 3],
    }));
    db.transaction((tx) => {
      for (const id of bookIds) {
        const folded = withFolded({
          title: `Title of ${id}`,
          authors: ["Some Author"],
          narrators: [],
          sortAs: "Author, Some",
        });
        tx.insert(book)
          .values({ id, ...folded })
          .run();
      }
      for (const values of copies) tx.insert(copy).values(values).run();
      for (const { id, bookId } of copies.slice(0, 200)) {
        tx.insert(loan)
          .values({
            direction: "lent",
            bookId,
            copyId: id,
            contactId: lena.id,
            startedOn: "2026-11-01",
          })
          .run();
      }
    });

    const res = await request("/api/v1/books/shelves", {
      token,
      headers: { "accept-encoding": "gzip" },
    });
    expect(res.headers.get("content-encoding")).toBe("gzip");
    const answer = JSON.parse(
      gunzipSync(await res.arrayBuffer()).toString(),
    ) as Shelves;
    expect(answer.books).toHaveLength(3000);
    expect(new Set(answer.books.map((b) => b.id)).size).toBe(3000);
    expect(answer.copies.map((c) => c.id).sort()).toEqual(
      copies.map((c) => c.id).sort(),
    );
  });
});
