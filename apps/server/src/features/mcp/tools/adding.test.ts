import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bookFile } from "../../../db/schema.ts";
import { createTestApp } from "../../../test/app.ts";
import { connectMcp } from "../../../test/mcp.ts";
import { recordedResponse } from "../../metadata/fixtures/recorded.ts";

/** Der Vorleser, of which the catalogues' answers are recorded. */
const isbn = "9783257229530";
const otherIsbn = "9783257073690";
const unknownId = "00000000-0000-4000-8000-000000000000";

let asked: string[];
beforeEach(() => {
  asked = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL) => {
      const url = new URL(input);
      asked.push(url.href);
      const { status, body, contentType } = recordedResponse(url);
      // The recording answers a DNB cover without its image.
      return new Response(
        url.pathname.endsWith("/cover") ? await jpeg() : body,
        { status, headers: { "content-type": contentType } },
      );
    }),
  );
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const jpeg = async () =>
  new Uint8Array(
    await sharp({
      create: { width: 40, height: 60, channels: 3, background: "#800" },
    })
      .jpeg()
      .toBuffer(),
  );

async function setup(env: Record<string, string> = {}) {
  const app = createTestApp({
    DNB_COVERS_URL: "https://portal.dnb.de/opac/mvb/cover",
    ...env,
  });
  const token = await app.setupAdmin();
  const send = async (path: string, body?: unknown, method = "POST") => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    expect(res.ok).toBe(true);
    // biome-ignore lint/suspicious/noExplicitAny: each route answers its own shape
    return (res.status === 204 ? null : await res.json()) as any;
  };
  const get = (path: string) => send(path, undefined, "GET");
  const { secret } = await send("/account/api-keys", {
    name: "Agent",
    access: "write",
  });
  const { call } = await connectMcp(app.app, secret);
  const books = async () =>
    app.db.$client.prepare("select id from book").all().length;
  const people = async () =>
    (await get("/contacts")).items.map((c: { name: string }) => c.name);
  const bookOf = (id: string) => get(`/books/${id}`);
  const readingOf = async (id: string) =>
    (await get(`/reading/books/${id}`)).current;
  const borrowedOf = async (id: string) =>
    (await get(`/loans/borrowed?bookId=${id}`)).items;
  return {
    ...app,
    call,
    send,
    get,
    books,
    people,
    bookOf,
    readingOf,
    borrowedOf,
  };
}

const byHand = { title: "Emma", authors: ["Jane Austen"], as: "owned" };

describe("add_book", () => {
  it("adds a book by ISBN to a place, with cover, genre and binding", async () => {
    const { call, send, bookOf } = await setup();
    const shelf = await send("/locations", { name: "Shelf A" });
    const { data } = await call("add_book", {
      isbn: "3-257-22953-4",
      as: "owned",
      locationId: shelf.id,
    });
    const stored = await bookOf(data.book.id);
    expect(data).toEqual({
      done: true,
      book: { id: stored.id, title: "Der Vorleser", authors: stored.authors },
      copy: {
        id: stored.copies[0].id,
        format: "paperback",
        place: "Shelf A",
      },
      fromCatalogue: {
        title: "Der Vorleser",
        authors: ["Bernhard Schlink"],
        publishedYear: 1997,
        pageCount: 206,
        genre: expect.any(String),
        binding: "paperback",
        cover: true,
        subtitle: "Roman",
        language: "de",
        description: false,
      },
      notes: [],
    });
    expect(stored).toMatchObject({
      subtitle: "Roman",
      isbns: [isbn],
      pageCount: 206,
      language: "de",
      coverUrl: expect.any(String),
    });
    expect(stored.genre).not.toBeNull();
    expect(stored.sources).toContain("dnb");
  });

  it("lets given details win over the catalogue's", async () => {
    const { call, bookOf } = await setup();
    const { data } = await call("add_book", {
      isbn,
      as: "owned",
      pageCount: 300,
      format: "hardcover",
    });
    expect(data.fromCatalogue).not.toHaveProperty("pageCount");
    expect(data.fromCatalogue).not.toHaveProperty("binding");
    expect(await bookOf(data.book.id)).toMatchObject({
      pageCount: 300,
      publishedYear: 1997,
      copies: [{ format: "hardcover" }],
    });
  });

  it("asks no catalogue when a title is given, and stores the ISBN", async () => {
    const { call, bookOf } = await setup();
    const { data } = await call("add_book", { ...byHand, isbn });
    expect(asked).toEqual([]);
    expect(data).not.toHaveProperty("fromCatalogue");
    expect(await bookOf(data.book.id)).toMatchObject({
      title: "Emma",
      isbns: [isbn],
    });
  });

  it("names a series the library does not have, and takes one it has", async () => {
    const { call, send, bookOf } = await setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const url = new URL(input);
        if (!url.hostname.includes("openlibrary")) {
          const { status, body } = recordedResponse(url);
          return new Response(body, { status });
        }
        return Response.json(
          url.pathname.startsWith("/isbn/")
            ? { series: ["harry potter #2"] }
            : { "ISBN:9780747538493": { title: "Chamber of Secrets" } },
        );
      }),
    );
    const first = await call("add_book", {
      isbn: "9780747538493",
      as: "owned",
    });
    expect(first.data.notes).toEqual([
      "The catalogue names a series that the library does not have (in outsideText), so no series was set.",
    ]);
    expect(first.data.outsideText).toEqual({
      series: { name: "harry potter", position: 2 },
    });
    expect((await bookOf(first.data.book.id)).series).toBeNull();
    expect((await send("/series", undefined, "GET")).items).toEqual([]);

    await send(`/books/${first.data.book.id}`, { isbns: [] }, "PATCH");
    await send("/series", { name: "Harry Potter" });
    const second = await call("add_book", {
      isbn: "9780747538493",
      as: "owned",
      differentFrom: [first.data.book.id],
    });
    expect(second.data.notes).toEqual([]);
    expect(second.data).not.toHaveProperty("outsideText");
    expect(second.data.fromCatalogue.series).toEqual({
      name: "Harry Potter",
      position: 2,
    });
  });

  it("saves a given subtitle and series, which it creates", async () => {
    const { call, bookOf } = await setup();
    const { data } = await call("add_book", {
      ...byHand,
      subtitle: "A Novel",
      series: { name: "Classics", position: 1.5 },
    });
    expect(data.newSeries).toBe(true);
    expect(await bookOf(data.book.id)).toMatchObject({
      subtitle: "A Novel",
      series: { name: "Classics", position: 1.5 },
    });
    const again = await call("add_book", {
      ...byHand,
      title: `${byHand.title}: A Novel`,
      series: { name: "classics" },
    });
    expect(again.data).toMatchObject({
      reason: "maybe_known",
      books: [{ id: data.book.id }],
    });
  });

  /** Google Books alone answers, with `info` about the ISBN. */
  function stubVolume(info: object | ((url: URL) => object)) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const url = new URL(input);
        if (url.hostname === "www.googleapis.com") {
          const volumeInfo = typeof info === "function" ? info(url) : info;
          return Response.json({ items: [{ volumeInfo }] });
        }
        const { status, body } = recordedResponse(
          new URL(url.href.replace(isbn, "9780000000002")),
        );
        return new Response(body, { status });
      }),
    );
  }

  it("brings a catalogue's values within what a book takes", async () => {
    const { call, bookOf } = await setup({ GOOGLE_BOOKS_API_KEY: "key" });
    stubVolume({
      title: `${"t".repeat(499)} and more`,
      subtitle: "s".repeat(600),
      authors: Array.from({ length: 21 }, (_, i) =>
        i ? `Author ${i}` : "a".repeat(201),
      ),
      description: "d".repeat(10_001),
      publishedDate: "1997",
      pageCount: 10_000_000,
    });
    const { data } = await call("add_book", { isbn, as: "owned" });
    const stored = await bookOf(data.book.id);
    expect(stored.title).toBe("t".repeat(499));
    expect(stored.subtitle).toBe("s".repeat(500));
    expect(stored.authors).toHaveLength(20);
    expect(stored.authors[0]).toBe("a".repeat(200));
    expect(stored.description).toBe("d".repeat(10_000));
    expect(data.fromCatalogue.description).toBe(true);
    expect(stored.pageCount).toBeNull();
    expect(data.fromCatalogue).not.toHaveProperty("pageCount");
  });

  it("adds one book when two of its ISBNs are sent at the same time", async () => {
    const { call, books } = await setup({ GOOGLE_BOOKS_API_KEY: "key" });
    stubVolume((url) => ({
      title: url.href.includes(isbn) ? "Emma" : "Emma.",
      authors: ["Jane Austen"],
    }));
    const answers = await Promise.all(
      [isbn, otherIsbn].map((isbn) => call("add_book", { isbn, as: "owned" })),
    );
    expect(answers.map(({ data }) => data.reason ?? "done").sort()).toEqual([
      "done",
      "maybe_known",
    ]);
    expect(await books()).toBe(1);
  });

  it("leaves out a series position that a book does not take", async () => {
    const { call, send, bookOf } = await setup();
    await send("/series", { name: "Harry Potter" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const url = new URL(input);
        if (!url.hostname.includes("openlibrary")) {
          const { status, body } = recordedResponse(url);
          return new Response(body, { status });
        }
        return Response.json(
          url.pathname.startsWith("/isbn/")
            ? { series: ["harry potter #22334"] }
            : { "ISBN:9780747538493": { title: "Chamber of Secrets" } },
        );
      }),
    );
    const { data } = await call("add_book", {
      isbn: "9780747538493",
      as: "owned",
    });
    expect(data.fromCatalogue.series).toEqual({ name: "Harry Potter" });
    expect((await bookOf(data.book.id)).series.name).toBe("Harry Potter");
  });

  it.each([
    ["The Mistake (Off-Campus Book 2)", "Kennedy, Elle"],
    ["The Mistake (Book 2)", "Elle Kennedy"],
  ])("asks when the library may have %s by %s", async (title, author) => {
    const { call, books } = await setup();
    await call("add_book", {
      title: "The Mistake",
      authors: ["Elle Kennedy"],
      as: "owned",
    });
    const { data } = await call("add_book", {
      title,
      authors: [author],
      as: "owned",
    });
    expect(data.reason).toBe("maybe_known");
    expect(await books()).toBe(1);
  });

  it("says that the book was added when its loan cannot be read", async () => {
    const { call, books, db } = await setup();
    const prepare = db.$client.prepare.bind(db.$client);
    vi.spyOn(db.$client, "prepare").mockImplementation((sql: string) => {
      if (sql.includes('"loan"."note"')) throw new Error("broken");
      return prepare(sql);
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { data } = await call("add_book", {
      title: "Emma",
      as: "borrowed",
      person: "Sophie",
      newPerson: true,
      day: "2026-01-05",
    });
    expect(data.error.message).toMatch(/^The book was added, but /);
    vi.restoreAllMocks();
    expect(await books()).toBe(1);
  });

  it.each(["known_isbn", "maybe_known"])(
    "does not take a file for the printed copy, %s",
    async (reason) => {
      const { call, send, db } = await setup();
      const book = await send("/books", {
        ...byHand,
        as: undefined,
        isbns: reason === "known_isbn" ? [isbn] : [],
        wantToRead: true,
      });
      db.insert(bookFile)
        .values({
          bookId: book.id,
          format: "epub",
          path: "emma.epub",
          size: 1,
          sha256: "a",
          uploadSha256: "a",
        })
        .run();
      const { data } = await call("add_book", {
        ...byHand,
        ...(reason === "known_isbn" ? { isbn } : {}),
      });
      expect(data.reason).toBe(reason);
      const found = data.books?.[0] ?? data;
      expect(found.files).toEqual(["epub"]);
      expect(found).not.toHaveProperty("copies");
      expect(data.message).toContain("Without copies");
      expect(data.message).not.toContain("(inLibrary), it may be");
    },
  );

  it("asks too about a book of this title that has no author", async () => {
    const { call, send, books } = await setup();
    const typed = await send("/books", { title: "Momo", copy: {} });
    const args = { title: "Momo", authors: ["Michael Ende"], as: "owned" };
    const { data } = await call("add_book", args);
    expect(data.reason).toBe("maybe_known");
    expect(data.books.map((book: { id: string }) => book.id)).toEqual([
      typed.id,
    ]);
    expect(await books()).toBe(1);
  });

  it("goes on to a third book when the ids are added up", async () => {
    const { call, send, books } = await setup();
    const a = await send("/books", { ...byHand, as: undefined, copy: {} });
    const args = { ...byHand, differentFrom: [a.id] };
    const b = (await call("add_book", args)).data.book.id;
    const question = await call("add_book", args);
    expect(question.data.message).toContain("already in differentFrom");
    expect(question.data.books.map((x: { id: string }) => x.id)).toEqual([b]);
    const c = await call("add_book", { ...args, differentFrom: [a.id, b] });
    expect(c.data.done).toBe(true);
    expect(await books()).toBe(3);
  });

  it("adds borrowed and wanted books", async () => {
    const { call, bookOf, borrowedOf, readingOf, people } = await setup();
    const borrowed = await call("add_book", {
      title: "Emma",
      as: "borrowed",
      person: "Sophie",
      newPerson: true,
      day: "2026-01-05",
      dueOn: "2026-02-05",
    });
    expect(borrowed.data).toEqual({
      done: true,
      book: { id: borrowed.data.book.id, title: "Emma", authors: [] },
      borrowedFrom: {
        name: "Sophie",
        since: "2026-01-05",
        dueOn: "2026-02-05",
      },
      notes: [],
    });
    expect(await borrowedOf(borrowed.data.book.id)).toHaveLength(1);
    expect((await bookOf(borrowed.data.book.id)).copies).toEqual([]);
    expect(await people()).toEqual(["Sophie"]);

    const wanted = await call("add_book", { title: "Ulysses", as: "wanted" });
    expect(wanted.data).toEqual({
      done: true,
      book: { id: wanted.data.book.id, title: "Ulysses", authors: [] },
      reading: { status: "want" },
      notes: [],
    });
    expect((await readingOf(wanted.data.book.id)).status).toBe("want");
  });

  it("asks about a person it does not know before it adds anything", async () => {
    const { call, books, send } = await setup();
    await send("/contacts", { name: "Sophie" });
    const lent = { title: "Emma", as: "borrowed", day: "2026-01-05" };
    const { data } = await call("add_book", { ...lent, person: "Sofie" });
    expect(data).toMatchObject({
      done: false,
      reason: "unknown_person",
      knownPeople: ["Sophie"],
    });
    expect(await books()).toBe(0);
    const known = await call("add_book", {
      ...lent,
      person: "sophie",
      newPerson: true,
    });
    expect(known.data.notes).toEqual([
      '"Sophie" was known already; nobody was added.',
    ]);
  });

  it("refuses input that does not go with `as`, and a missing day", async () => {
    const { call, books } = await setup();
    const wrong = [
      { ...byHand, person: "Anna" },
      { ...byHand, newPerson: true },
      { ...byHand, dueOn: "2026-01-05" },
      { ...byHand, day: "2026-01-05" },
      { ...byHand, as: "wanted", day: "2026-01-05" },
      { ...byHand, as: "wanted", locationId: unknownId },
      { ...byHand, as: "wanted", format: "paperback" },
      { ...byHand, as: "borrowed", person: "Anna", format: "paperback" },
      { ...byHand, as: "borrowed", day: "2026-01-05" },
      { as: "owned", authors: ["Jane Austen"] },
      { isbn, as: "owned", authors: [] },
    ];
    for (const args of wrong) {
      const { data } = await call("add_book", args);
      expect(data.error?.code, JSON.stringify(args)).toBe("validation_failed");
    }
    for (const args of [
      { ...byHand, as: "borrowed", person: "Anna" },
      { ...byHand, startReading: true },
    ]) {
      const { data } = await call("add_book", args);
      expect(data.error.code).toBe("day_needed");
    }
    const place = await call("add_book", { ...byHand, locationId: unknownId });
    expect(place.data.error.code).toBe("unknown_location");
    const bad = await call("add_book", { isbn: "../locations", as: "owned" });
    expect(bad.data.error.code).toBe("invalid_isbn");
    expect(await books()).toBe(0);
  });

  it("asks when the ISBN is known, also for a book only borrowed once", async () => {
    const { call, send, books } = await setup();
    const loan = await send("/books", {
      title: "Der Vorleser",
      isbns: [isbn],
      borrowedFrom: { name: "Sophie" },
      borrowedOn: "2026-01-05",
    });
    await send(
      `/loans/${(await send(`/loans/borrowed?bookId=${loan.id}`, undefined, "GET")).items[0].id}/return`,
      { endedOn: "2026-01-09" },
    );
    for (const as of ["owned", "wanted"]) {
      const { data } = await call("add_book", {
        isbn,
        as,
        differentFrom: [loan.id],
      });
      expect(data).toMatchObject({
        done: false,
        reason: "known_isbn",
        book: { id: loan.id, title: "Der Vorleser", inLibrary: false },
      });
      expect(data.message).not.toContain("Der Vorleser");
      expect(data.message).toContain(
        as === "owned" ? "add_to_book" : "set_reading_status",
      );
    }
    expect(asked).toEqual([]);
    expect(await books()).toBe(1);
  });

  it("adds a book whose ISBN sits on another one, without the ISBN", async () => {
    const { call, send, books } = await setup();
    await send("/books", { title: "Momo", isbns: [isbn], copy: {} });
    const args = { isbn, as: "owned" };
    const { data } = await call("add_book", args);
    expect(data.reason).toBe("known_isbn");
    expect(data.message).toContain("title and authors and without isbn");
    const added = await call("add_book", {
      ...args,
      isbn: undefined,
      title: "Der Vorleser",
      authors: ["Bernhard Schlink"],
    });
    expect(added.data.done).toBe(true);
    expect(await books()).toBe(2);
  });

  it("answers known_isbn when the book was added during the lookup", async () => {
    const { call, send, books } = await setup();
    const answered = fetch;
    let added: Promise<unknown> | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        added ??= send("/books", {
          title: "Meanwhile",
          isbns: [isbn],
          copy: {},
        });
        await added;
        return answered(input);
      }),
    );
    const { data } = await call("add_book", { isbn, as: "owned" });
    expect(data).toMatchObject({
      done: false,
      reason: "known_isbn",
      book: { title: "Meanwhile", inLibrary: true },
      copies: [{ id: expect.any(String) }],
    });
    expect(await books()).toBe(1);
  });

  it("asks for the same title and author, and adds with differentFrom", async () => {
    const { call, send, books } = await setup();
    const first = await send("/books", { ...byHand, as: undefined, copy: {} });
    const args = { title: "emma", authors: ["jane austen"], as: "owned" };
    const question = await call("add_book", args);
    expect(question.data).toMatchObject({
      done: false,
      reason: "maybe_known",
      books: [{ id: first.id, inLibrary: true, copies: [{}] }],
    });
    expect(await books()).toBe(1);

    const confirmed = { ...args, differentFrom: [first.id] };
    const added = await call("add_book", confirmed);
    expect(added.data.done).toBe(true);
    const again = await call("add_book", confirmed);
    expect(again.data).toMatchObject({
      done: false,
      reason: "maybe_known",
      books: [{ id: added.data.book.id }],
    });
    expect(again.data.books).toHaveLength(1);
    expect(await books()).toBe(2);
  });

  it("asks for the same title when no author is given", async () => {
    const { call, send } = await setup();
    const first = await send("/books", { ...byHand, as: undefined, copy: {} });
    await send("/books", { title: "Emma and Me", copy: {} });
    const { data } = await call("add_book", { title: "EMMA", as: "wanted" });
    expect(data.reason).toBe("maybe_known");
    expect(data.books.map((book: { id: string }) => book.id)).toEqual([
      first.id,
    ]);
  });

  it.each([
    ["owned", {}],
    ["borrowed", { person: "Sophie", newPerson: true, day: "2026-01-05" }],
    ["wanted", {}],
  ])(
    "adds one book when called twice with details by hand, %s",
    async (as, rest) => {
      const { call, books } = await setup();
      const { as: _, ...emma } = byHand;
      for (const details of [{ title: "Momo" }, emma]) {
        const args = { ...details, as, ...rest };
        expect((await call("add_book", args)).data.done).toBe(true);
        expect((await call("add_book", args)).data.reason).toBe("maybe_known");
      }
      expect(await books()).toBe(2);
    },
  );

  it("starts reading on the day given", async () => {
    const { call, readingOf, borrowedOf } = await setup();
    const owned = await call("add_book", {
      ...byHand,
      startReading: true,
      day: "2026-01-05",
    });
    expect(owned.data.reading).toEqual({
      status: "reading",
      startedOn: "2026-01-05",
    });
    expect(await readingOf(owned.data.book.id)).toMatchObject({
      status: "reading",
      startedOn: "2026-01-05",
    });

    const borrowed = await call("add_book", {
      title: "Ulysses",
      as: "borrowed",
      person: "Sophie",
      newPerson: true,
      startReading: true,
      day: "2026-01-06",
    });
    const [loan] = await borrowedOf(borrowed.data.book.id);
    expect(loan.startedOn).toBe("2026-01-06");
    expect((await readingOf(borrowed.data.book.id)).startedOn).toBe(
      "2026-01-06",
    );

    const wanted = await call("add_book", {
      title: "Momo",
      as: "wanted",
      startReading: true,
      day: "2026-01-07",
    });
    expect(wanted.data.reading.status).toBe("reading");
    expect(wanted.data.notes).toEqual([
      "It is recorded as being read, not on the want list. The library has no copy of it.",
    ]);
    expect((await readingOf(wanted.data.book.id)).status).toBe("reading");
  });

  it("adds nothing for a day in the future", async () => {
    const { call, books } = await setup();
    const { data } = await call("add_book", {
      ...byHand,
      startReading: true,
      day: "2999-01-01",
    });
    expect(data.error.code).toBe("day_in_future");
    expect(await books()).toBe(0);
  });

  it("says what to do when no catalogue knows the ISBN", async () => {
    const { call, books } = await setup();
    const { data } = await call("add_book", {
      isbn: "9780000000002",
      as: "owned",
    });
    expect(data.error.code).toBe("metadata_not_found");
    expect(data.error.message).toContain("title and authors");
    expect(await books()).toBe(0);
  });

  it("says when the catalogues do not answer", async () => {
    const { call, books } = await setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    const { data } = await call("add_book", { isbn, as: "owned" });
    expect(data.error.code).toBe("metadata_unavailable");
    expect(data.error.message).toContain("try again");
    expect(await books()).toBe(0);
  });
});

describe("add_to_book", () => {
  async function withBook() {
    const app = await setup();
    const shelf = await app.send("/locations", { name: "Shelf A" });
    const book = await app.send("/books", {
      title: "Emma",
      copy: { format: "paperback" },
    });
    return { ...app, shelf, book };
  }

  it("adds a copy and remembers the edition's ISBN", async () => {
    const { call, book, shelf, bookOf } = await withBook();
    const { data } = await call("add_to_book", {
      bookId: book.id,
      as: "copy",
      locationId: shelf.id,
      format: "hardcover",
      isbn: "3-257-22953-4",
    });
    const stored = await bookOf(book.id);
    expect(data).toEqual({
      done: true,
      book: { id: book.id, title: "Emma", authors: [] },
      copy: { id: stored.copies[1].id, format: "hardcover", place: "Shelf A" },
      isbnStored: isbn,
      notes: [],
    });
    expect(stored.isbns).toEqual([isbn]);
  });

  it("keeps the other ISBNs and writes no ISBN twice", async () => {
    const { call, book, send, bookOf } = await withBook();
    await send(`/books/${book.id}`, { isbns: [isbn] }, "PATCH");
    const added = await call("add_to_book", {
      bookId: book.id,
      as: "copy",
      format: "hardcover",
      isbn: otherIsbn,
    });
    expect(added.data.isbnStored).toBe(otherIsbn);
    const again = await call("add_to_book", {
      bookId: book.id,
      as: "copy",
      format: "other",
      isbn,
    });
    expect(again.data).not.toHaveProperty("isbnStored");
    expect(again.data.notes).toEqual(["The book had that ISBN already."]);
    expect((await bookOf(book.id)).isbns.sort()).toEqual(
      [isbn, otherIsbn].sort(),
    );
  });

  it("changes nothing when the ISBN is another book's", async () => {
    const { call, book, send, bookOf } = await withBook();
    const other = await send("/books", {
      title: "Momo",
      isbns: [isbn],
      copy: {},
    });
    const { data, isError } = await call("add_to_book", {
      bookId: book.id,
      as: "copy",
      isbn,
    });
    expect(isError).toBe(true);
    expect(data.error).toMatchObject({
      code: "isbn_taken",
      book: { id: other.id, title: "Momo" },
    });
    expect(data.error.message).not.toContain("Momo");
    const stored = await bookOf(book.id);
    expect(stored.copies).toHaveLength(1);
    expect(stored.isbns).toEqual([]);
  });

  it("asks before a second copy of the same format in the same place", async () => {
    const { call, book, shelf, bookOf } = await withBook();
    const args = { bookId: book.id, as: "copy", format: "paperback", isbn };
    const question = await call("add_to_book", args);
    expect(question.data).toMatchObject({
      done: false,
      reason: "maybe_known_copy",
      copies: [{ id: book.copies[0].id, format: "paperback" }],
    });
    expect((await bookOf(book.id)).isbns).toEqual([]);

    const confirmed = { ...args, differentFrom: [book.copies[0].id] };
    const added = await call("add_to_book", confirmed);
    expect(added.data.done).toBe(true);
    const again = await call("add_to_book", confirmed);
    expect(again.data.copies).toEqual([
      { id: added.data.copy.id, format: "paperback" },
    ]);
    expect((await bookOf(book.id)).copies).toHaveLength(2);

    // Another place or another format is another copy.
    for (const rest of [{ locationId: shelf.id }, { format: "hardcover" }]) {
      const other = await call("add_to_book", { ...args, ...rest });
      expect(other.data.done).toBe(true);
    }
  });

  it("asks about every copy there when the format is not said", async () => {
    const { call, book, bookOf } = await withBook();
    const { data } = await call("add_to_book", { bookId: book.id, as: "copy" });
    expect(data.reason).toBe("maybe_known_copy");
    expect(data.copies).toEqual([
      { id: book.copies[0].id, format: "paperback" },
    ]);
    expect((await bookOf(book.id)).copies).toHaveLength(1);
  });

  it("asks about a copy there whose format is not known", async () => {
    const { call, send, bookOf } = await setup();
    const book = await send("/books", { title: "Emma", copy: {} });
    const { data } = await call("add_to_book", {
      bookId: book.id,
      as: "copy",
      format: "paperback",
    });
    expect(data.reason).toBe("maybe_known_copy");
    expect(data.copies).toEqual([{ id: book.copies[0].id }]);
    expect((await bookOf(book.id)).copies).toHaveLength(1);
  });

  it("goes on to a third copy when the ids are added up", async () => {
    const { call, book, bookOf } = await withBook();
    const args = {
      bookId: book.id,
      as: "copy",
      format: "paperback",
      differentFrom: [book.copies[0].id],
    };
    const second = (await call("add_to_book", args)).data.copy.id;
    const question = await call("add_to_book", args);
    expect(question.data.message).toContain("already in differentFrom");
    expect(question.data.copies.map((x: { id: string }) => x.id)).toEqual([
      second,
    ]);
    const third = await call("add_to_book", {
      ...args,
      differentFrom: [book.copies[0].id, second],
    });
    expect(third.data.done).toBe(true);
    expect((await bookOf(book.id)).copies).toHaveLength(3);
  });

  it("records a borrowed one, once for a person", async () => {
    const { call, book, borrowedOf } = await withBook();
    const args = {
      bookId: book.id,
      as: "borrowed",
      person: "Sophie",
      newPerson: true,
      day: "2026-01-05",
      isbn,
    };
    const first = await call("add_to_book", args);
    expect(first.data).toEqual({
      done: true,
      book: { id: book.id, title: "Emma", authors: [] },
      borrowedFrom: { name: "Sophie", since: "2026-01-05" },
      isbnStored: isbn,
      notes: [],
    });
    const again = await call("add_to_book", { ...args, person: "sophie" });
    expect(again.data.error).toMatchObject({
      code: "already_borrowed",
      since: "2026-01-05",
    });
    expect(again.data.error.message).toContain('from "Sophie" since');
    expect(again.data.error.message).toContain("return_book");
    expect(await borrowedOf(book.id)).toHaveLength(1);
    const other = await call("add_to_book", { ...args, person: "Anna" });
    expect(other.data.done).toBe(true);
    expect(await borrowedOf(book.id)).toHaveLength(2);
  });

  it("records a loan sent twice at the same time once", async () => {
    const { call, book, borrowedOf } = await withBook();
    const args = {
      bookId: book.id,
      as: "borrowed",
      person: "Sophie",
      newPerson: true,
      day: "2026-01-05",
    };
    const answers = await Promise.all([
      call("add_to_book", args),
      call("add_to_book", args),
    ]);
    expect(
      answers.map(({ data }) => data.error?.code ?? "done").sort(),
    ).toEqual(["already_borrowed", "done"]);
    expect(await borrowedOf(book.id)).toHaveLength(1);
  });

  it("keeps both ISBNs that are sent at the same time", async () => {
    const { call, book, bookOf } = await withBook();
    const answers = await Promise.all([
      call("add_to_book", {
        bookId: book.id,
        as: "copy",
        format: "hardcover",
        isbn,
      }),
      call("add_to_book", {
        bookId: book.id,
        as: "copy",
        format: "other",
        isbn: otherIsbn,
      }),
    ]);
    expect(answers.map(({ data }) => data.isbnStored)).toEqual([
      isbn,
      otherIsbn,
    ]);
    expect((await bookOf(book.id)).isbns.sort()).toEqual(
      [isbn, otherIsbn].sort(),
    );
  });

  it("checks everything before it stores an ISBN", async () => {
    const { call, book, bookOf, people } = await withBook();
    const copy = { bookId: book.id, as: "copy", isbn };
    const loan = { bookId: book.id, as: "borrowed", person: "Anna", isbn };
    const failing: [object, string][] = [
      [{ ...copy, locationId: unknownId }, "unknown_location"],
      [{ ...copy, day: "2026-01-05" }, "validation_failed"],
      [{ ...copy, person: "Anna" }, "validation_failed"],
      [{ ...copy, location: "Living room" }, "validation_failed"],
      [
        { ...loan, day: "2026-01-05", differentFrom: [book.copies[0].id] },
        "validation_failed",
      ],
      [
        { ...loan, format: "paperback", day: "2026-01-05" },
        "validation_failed",
      ],
      [{ bookId: book.id, as: "borrowed", isbn }, "validation_failed"],
      [loan, "day_needed"],
      [{ ...loan, day: "2026-01-05", dueOn: "2026-01-04" }, "due_before_start"],
      [{ ...copy, isbn: "123" }, "invalid_isbn"],
      [{ ...copy, bookId: unknownId }, "not_found"],
    ];
    for (const [args, code] of failing) {
      const { data } = await call("add_to_book", args);
      expect(data.error?.code, JSON.stringify(args)).toBe(code);
    }
    const unknown = await call("add_to_book", { ...loan, day: "2026-01-05" });
    expect(unknown.data.reason).toBe("unknown_person");
    expect((await bookOf(book.id)).isbns).toEqual([]);
    expect(await people()).toEqual([]);
  });

  it("says that the ISBN was stored when the second write fails", async () => {
    const { call, book, bookOf, db } = await withBook();
    db.$client.exec(
      "create trigger no_copy before insert on copy begin select raise(abort, 'no'); end",
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { data } = await call("add_to_book", {
      bookId: book.id,
      as: "copy",
      format: "hardcover",
      isbn,
    });
    expect(data.error.message).toMatch(/^The ISBN was stored, but /);
    expect((await bookOf(book.id)).isbns).toEqual([isbn]);
  });
});
