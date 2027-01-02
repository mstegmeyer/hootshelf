import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bookFile, contact, loan, location, reading } from "../../db/schema.ts";
import { bareBook } from "../../test/books.ts";
import { deleteBookIfUnreferenced } from "./service.ts";
import { setup, shelves } from "./test-setup.ts";

describe("books", () => {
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
    const { db, paths, clock, addBook } = await setup();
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
    expect(await deleteBookIfUnreferenced(db, paths, clock, book.id)).toEqual({
      kept: true,
      inLibrary: true,
    });
  });
});

describe("changing several books at once", () => {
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
    expect(res.body).toMatchObject({ moved: 3, skipped: [] });
    expect(await where(one.id)).toEqual(["Study", "Study"]);
    expect(await where(two.id)).toEqual(["Study"]);

    const cleared = await call("/books/move-copies", "POST", {
      bookIds: [two.id],
      to: null,
    });
    expect(cleared.body).toMatchObject({ moved: 1, skipped: [] });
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
    expect(res.body).toMatchObject({
      moved: 1,
      skipped: [elsewhere.id, ebookOnly],
    });
    expect(await where(both.id)).toEqual(["Study", null]);
    expect(await where(elsewhere.id)).toEqual([null]);

    const all = await call("/books/move-copies", "POST", {
      bookIds: [ebookOnly],
      to: study.id,
    });
    expect(all.body).toEqual({ moved: 0, skipped: [ebookOnly], before: [] });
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

  it("takes a move back, but not for what moved on since or lost its place", async () => {
    const { call, addBook, study, shelf, home, where } = await shelves();
    const lake = (await call("/locations", "POST", { name: "Lake" })).body as {
      id: string;
    };
    const one = await addBook({ title: "One", copy: { locationId: shelf.id } });
    const two = await addBook({ title: "Two", copy: { locationId: lake.id } });
    const three = await addBook({ title: "Three", copy: {} });
    const four = await addBook({
      title: "Four",
      copy: { locationId: study.id },
    });
    const res = await call("/books/move-copies", "POST", {
      bookIds: [one.id, two.id, three.id, four.id],
      to: study.id,
    });
    const { before } = res.body as {
      before: { copyId: string; locationId: string | null }[];
    };
    // The one that stood there already did not move.
    expect(before).toHaveLength(3);
    await call(`/books/${two.id}/copies/${two.copies[0]?.id}`, "PATCH", {
      locationId: home.id,
    });

    const unknown = await call("/books/move-copies/back", "POST", {
      items: before,
      from: "nope",
    });
    expect(unknown.body).toEqual({ moved: 0, skipped: 3 });

    const back = await call("/books/move-copies/back", "POST", {
      items: [...before, { copyId: "nope", locationId: null }],
      from: study.id,
    });
    expect(back).toEqual({ status: 200, body: { moved: 2, skipped: 2 } });
    expect(await where(one.id)).toEqual(["Home / Shelf"]);
    expect(await where(two.id)).toEqual(["Home"]);
    expect(await where(three.id)).toEqual([null]);
    expect(await where(four.id)).toEqual(["Study"]);

    const again = await call("/books/move-copies/back", "POST", {
      items: before,
      from: study.id,
    });
    // Those that are back already count as taken back.
    expect(again.body).toEqual({ moved: 2, skipped: 1 });
    expect(await where(two.id)).toEqual(["Home"]);
  });

  it("answers an Undo sent again as the first time", async () => {
    const { call, addBook, study, shelf, where } = await shelves();
    const one = await addBook({ title: "One", copy: { locationId: shelf.id } });
    const two = await addBook({ title: "Two", copy: {} });
    const res = await call("/books/move-copies", "POST", {
      bookIds: [one.id, two.id],
      to: study.id,
    });
    const body = {
      items: (res.body as { before: unknown }).before,
      from: study.id,
    };
    for (let sent = 0; sent < 2; sent += 1) {
      const back = await call("/books/move-copies/back", "POST", body);
      expect(back.body).toEqual({ moved: 2, skipped: 0 });
    }
    expect(await where(one.id)).toEqual(["Home / Shelf"]);
    expect(await where(two.id)).toEqual([null]);
  });

  it("leaves a copy whose former place is gone", async () => {
    const { db, call, addBook, study, shelf, where } = await shelves();
    const one = await addBook({ title: "One", copy: { locationId: shelf.id } });
    const res = await call("/books/move-copies", "POST", {
      bookIds: [one.id],
      to: study.id,
    });
    db.delete(location).where(eq(location.id, shelf.id)).run();
    const back = await call("/books/move-copies/back", "POST", {
      items: (res.body as { before: unknown }).before,
      from: study.id,
    });
    expect(back.body).toEqual({ moved: 0, skipped: 1 });
    expect(await where(one.id)).toEqual(["Study"]);
  });
});

describe("sending an add again", () => {
  const bookId = "0b8a4c2e-9d7f-4e1a-b3c5-1f2a3b4c5d6e";
  const copyId = "7e6d5c4b-3a29-4817-a605-9f8e7d6c5b4a";

  it.each([
    ["with an ISBN", { isbns: ["9780156001311"] }],
    ["without an ISBN", {}],
  ])("makes one book %s", async (_, isbns) => {
    const { call, db } = await setup();
    const send = () =>
      call("/books", "POST", {
        id: bookId,
        title: "Dune",
        copy: {},
        startedOn: "2026-10-02",
        ...isbns,
      });
    const first = await send();
    const second = await send();
    expect(second).toEqual(first);
    expect(second.body.id).toBe(bookId);
    expect(second.body.copies).toHaveLength(1);
    expect((await call("/books")).body.total).toBe(1);
    expect(db.select().from(reading).all()).toHaveLength(1);
  });

  it("makes one copy, and refuses another book's id", async () => {
    const { call, addBook } = await setup();
    const dune = await addBook({ title: "Dune" });
    const emma = await addBook({ title: "Emma" });
    const send = (id: string) =>
      call(`/books/${id}/copies`, "POST", { id: copyId });
    await send(dune.id);
    const again = await send(dune.id);
    expect(again.status).toBe(201);
    expect(again.body.copies).toHaveLength(2);
    const other = await send(emma.id);
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe("id_taken");
  });
});
