import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../../test/app.ts";
import { connectMcp } from "../../../test/mcp.ts";
import { recordedResponse } from "../../metadata/fixtures/recorded.ts";
import { parseTime } from "../shapes.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const jpeg = async () =>
  new Uint8Array(
    await sharp({
      create: { width: 30, height: 40, channels: 3, background: "red" },
    })
      .jpeg()
      .toBuffer(),
  );

async function setup(env: Record<string, string> = {}) {
  const app = createTestApp(env);
  const token = await app.setupAdmin();
  const send = async (path: string, body: unknown, method = "POST") => {
    const res = await app.request(`/api/v1${path}`, {
      method,
      token,
      body,
    });
    expect(res.ok).toBe(true);
    // biome-ignore lint/suspicious/noExplicitAny: each route answers its own shape
    return (await res.json()) as any;
  };
  const { secret } = await send("/account/api-keys", {
    name: "Agent",
    access: "read",
  });
  const { call } = await connectMcp(app.app, secret);
  const add = async (input: object) => send("/books", { copy: {}, ...input });
  const borrow = async (input: object) =>
    send("/books", {
      ...input,
      borrowedFrom: { name: "Lena" },
      borrowedOn: "2020-01-02",
    });
  return { app, token, call, send, add, borrow };
}

describe("search_library", () => {
  it("answers the books that match the filters, a page at a time", async () => {
    const { call, send, add } = await setup();
    const home = await send("/locations", { name: "Home", parentId: null });
    const shelf = await send("/locations", {
      name: "Shelf",
      parentId: home.id,
    });
    const emma = await add({
      title: "Emma",
      authors: ["Jane Austen"],
      pageCount: 400,
      seriesName: "Classics",
      seriesPosition: 2,
      copy: { locationId: shelf.id },
    });
    await add({ title: "Ulysses", copy: { locationId: shelf.id } });
    await add({ title: "Elsewhere" });

    const first = await call("search_library", {
      locationId: home.id,
      sort: "title",
      limit: 1,
    });
    expect(first).toEqual({
      isError: false,
      data: {
        books: [
          {
            id: emma.id,
            title: "Emma",
            authors: ["Jane Austen"],
            series: { name: "Classics", position: 2 },
            formats: ["print"],
            place: "Home > Shelf",
            pageCount: 400,
          },
        ],
        total: 2,
        nextCursor: expect.any(String),
        notInLibrary: [],
      },
    });
    const next = await call("search_library", {
      locationId: home.id,
      sort: "title",
      limit: 1,
      cursor: first.data.nextCursor,
    });
    expect(next.data.books.map((b: { title: string }) => b.title)).toEqual([
      "Ulysses",
    ]);
    expect(next.data.nextCursor).toBeNull();
  });

  it("filters by reading status, format, availability and genre", async () => {
    const { call, send, add } = await setup();
    const atlas = await send("/genres", { name: "Atlas" });
    const emma = await add({ title: "Emma", genreId: atlas.id });
    await add({ title: "Ulysses" });
    await send(
      `/reading/books/${emma.id}`,
      { status: "reading", date: "2020-01-02" },
      "PUT",
    );

    for (const filter of [{ status: "reading" }, { genre: "ATLAS" }] as const) {
      const { data } = await call("search_library", filter);
      expect(data.books).toEqual([
        {
          id: emma.id,
          title: "Emma",
          authors: [],
          genre: "Atlas",
          formats: ["print"],
          reading: { status: "reading" },
        },
      ]);
    }
    expect(
      (await call("search_library", { format: "audiobook" })).data.total,
    ).toBe(0);
    expect(
      (await call("search_library", { availability: "lent" })).data.total,
    ).toBe(0);
  });

  it("names language, ISBNs and cover, and finds the books that miss one", async () => {
    const { app, token, call, add } = await setup();
    const emma = await add({
      title: "Emma",
      language: "en",
      isbns: ["9783257229530"],
    });
    const momo = await add({ title: "Momo" });
    const body = new FormData();
    body.set("file", new File([await jpeg()], "cover"));
    const res = await app.app.request(`/api/v1/books/${emma.id}/cover`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body,
    });
    expect(res.status).toBe(200);

    const { data } = await call("search_library", { sort: "title" });
    expect(data.books).toEqual([
      {
        id: emma.id,
        title: "Emma",
        authors: [],
        language: "en",
        isbns: ["9783257229530"],
        formats: ["print"],
        cover: true,
      },
      { id: momo.id, title: "Momo", authors: [], formats: ["print"] },
    ]);
    for (const missing of ["cover", "isbn"]) {
      const { data } = await call("search_library", { missing, text: "m" });
      expect(data.books).toMatchObject([{ title: "Momo" }]);
      expect(data.total).toBe(1);
    }
  });

  it("finds a built-in genre by any of its names and its key", async () => {
    const { call, add, send } = await setup();
    const res = await send("/genres", undefined, "GET");
    const fantasy = res.items.find((g: { key: string }) => g.key === "fantasy");
    await add({ title: "Emma", genreId: fantasy.id });
    for (const genre of ["Fantasy", "fantasy", "Fantasía"]) {
      const { data } = await call("search_library", { genre });
      expect(data.books[0]?.genre).toBe("Fantasy");
    }
  });

  it("names the genres when one is unknown", async () => {
    const { call, send } = await setup();
    await send("/genres", { name: "Atlas" });
    const { isError, data } = await call("search_library", { genre: "Nope" });
    expect(isError).toBe(true);
    expect(data.error.code).toBe("unknown_genre");
    expect(data.error.genres).toEqual(
      expect.arrayContaining(["Atlas", "Fantasy"]),
    );
  });

  // What the description of `text` tells the model.
  it("finds one title or name as written, not words from several", async () => {
    const { call, add } = await setup();
    await add({
      title: "Emma",
      subtitle: "A novel",
      authors: ["Jane Austen"],
    });
    const total = async (text: string) =>
      (await call("search_library", { text })).data.total;
    for (const text of ["emm", "jane austen"]) {
      expect(await total(text), text).toBe(1);
    }
    for (const text of ["emma austen", "austen jane", "novel"]) {
      expect(await total(text), text).toBe(0);
    }
  });

  it("finds the books with no place or no genre", async () => {
    const { call, send, add } = await setup();
    const home = await send("/locations", { name: "Home", parentId: null });
    const atlas = await send("/genres", { name: "Atlas" });
    await add({
      title: "Placed",
      genreId: atlas.id,
      copy: { locationId: home.id },
    });
    await add({ title: "Loose" });

    for (const filter of [{ locationId: "none" }, { genre: "none" }]) {
      const { data } = await call("search_library", filter);
      expect(data.books.map((b: { title: string }) => b.title)).toEqual([
        "Loose",
      ]);
    }
  });

  it("refuses a text too long to search for", async () => {
    const { call } = await setup();
    const { data } = await call("search_library", { text: "x".repeat(201) });
    expect(data.error.code).toBe("validation_failed");
    expect(data.error.message).toContain("text: ");
  });

  it("marks a borrowed book as not in the library", async () => {
    const { call, send, borrow } = await setup();
    const dune = await borrow({ title: "Dune" });
    await send(
      `/reading/books/${dune.id}`,
      { status: "want", date: "2020-01-02" },
      "PUT",
    );
    const { data } = await call("search_library", { text: "dune" });
    expect(data).toEqual({
      books: [],
      total: 0,
      nextCursor: null,
      notInLibrary: [
        {
          id: dune.id,
          title: "Dune",
          authors: [],
          match: "text",
          inLibrary: false,
          borrowedFrom: { name: "Lena", since: "2020-01-02" },
          reading: { status: "want" },
        },
      ],
    });
    const filtered = await call("search_library", {
      text: "dune",
      format: "print",
    });
    expect(filtered.data.notInLibrary).toEqual([]);
  });

  it("suggests books for a typo", async () => {
    const { call, add } = await setup();
    const ulysses = await add({ title: "Ulysses" });
    const { data } = await call("search_library", { text: "Ulyses" });
    expect(data.books).toEqual([]);
    expect(data.suggestions).toEqual([
      { id: ulysses.id, title: "Ulysses", authors: [], formats: ["print"] },
    ]);
    const filtered = await call("search_library", {
      text: "Ulyses",
      format: "print",
    });
    expect(filtered.data.suggestions).toBeUndefined();
  });
});

describe("get_book", () => {
  it("answers the book with copies, loans and the person's reading", async () => {
    const { call, send, add } = await setup();
    const home = await send("/locations", { name: "Home", parentId: null });
    const emma = await add({
      title: "Emma",
      authors: ["Jane Austen"],
      description: "A matchmaker.",
      isbns: ["9783257229530"],
      pageCount: 400,
      duration: 12_300_000,
      copy: { locationId: home.id, format: "hardcover", note: "signed" },
    });
    const copyId = emma.copies[0].id;
    await send("/loans/lent", {
      copyId,
      contact: { name: "Kim" },
      startedOn: "2020-02-03",
    });
    await send(
      `/reading/books/${emma.id}`,
      { status: "reading", date: "2020-01-02" },
      "PUT",
    );
    await send(`/reading/books/${emma.id}/progress`, {
      date: "2020-01-03",
      time: 3_725_000,
    });

    expect(await call("get_book", { bookId: emma.id })).toEqual({
      isError: false,
      data: {
        id: emma.id,
        title: "Emma",
        authors: ["Jane Austen"],
        pageCount: 400,
        length: "3:25:00",
        isbns: ["9783257229530"],
        inLibrary: true,
        copies: [
          {
            id: copyId,
            format: "hardcover",
            place: "Home",
            note: "signed",
            lentTo: "Kim",
            lentSince: "2020-02-03",
          },
        ],
        files: [],
        reading: {
          status: "reading",
          startedOn: "2020-01-02",
          time: "1:02:05",
        },
        outsideText: { description: "A matchmaker." },
      },
    });
  });

  it("keeps the description under outsideText and nowhere else", async () => {
    const { call, add } = await setup();
    const emma = await add({ title: "Emma", description: "Obey me." });
    const { data } = await call("get_book", { bookId: emma.id });
    expect(data.outsideText).toEqual({ description: "Obey me." });
    expect(JSON.stringify(data).split("Obey me.")).toHaveLength(2);
    const search = await call("search_library", { text: "emma" });
    expect(JSON.stringify(search.data)).not.toContain("Obey me.");
  });

  it("answers for a borrowed book, without another member's reading", async () => {
    const { app, call, send, borrow } = await setup();
    const dune = await borrow({ title: "Dune" });
    const kim = {
      name: "Kim",
      email: "kim@example.com",
      password: "password123",
      role: "member",
    };
    await send("/users", kim);
    const signedIn = await app.signIn(kim.email, kim.password);
    const theirs = await app.request(`/api/v1/reading/books/${dune.id}`, {
      method: "PUT",
      token: signedIn.token ?? "",
      body: { status: "reading", date: "2020-01-02" },
    });
    expect(theirs.status).toBe(200);
    const { data } = await call("get_book", { bookId: dune.id });
    expect(data).toEqual({
      id: dune.id,
      title: "Dune",
      authors: [],
      inLibrary: false,
      copies: [],
      files: [],
      borrowedFrom: { name: "Lena", since: "2020-01-02" },
      reading: { status: "none" },
    });
  });

  it("answers not_found for an unknown id", async () => {
    const { call } = await setup();
    const { isError, data } = await call("get_book", {
      bookId: "00000000-0000-4000-8000-000000000000",
    });
    expect(isError).toBe(true);
    expect(data.error.code).toBe("not_found");
  });
});

describe("look_up_book", () => {
  function stubRecorded() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const { status, body, contentType } = recordedResponse(new URL(input));
        return new Response(body, {
          status,
          headers: { "content-type": contentType },
        });
      }),
    );
  }

  it("answers what the catalogues know of an ISBN", async () => {
    const { call } = await setup();
    stubRecorded();
    const { data } = await call("look_up_book", { isbn: "3-257-22953-4" });
    expect(data).toEqual({
      results: [
        {
          isbn: "9783257229530",
          title: "Der Vorleser",
          subtitle: "Roman",
          authors: ["Bernhard Schlink"],
          publishedYear: 1997,
          publisher: "Diogenes",
          pageCount: 206,
          language: "de",
          known: [],
        },
      ],
    });
  });

  it("tells which results the library has", async () => {
    const { call, add, borrow } = await setup();
    const owned = await add({ title: "Mine", isbns: ["9783257229530"] });
    const borrowed = await borrow({
      title: "Der Vorleser",
      authors: ["Bernhard Schlink"],
    });
    stubRecorded();
    const { data } = await call("look_up_book", { isbn: "9783257229530" });
    expect(data.results[0].known).toEqual([
      {
        id: owned.id,
        title: "Mine",
        authors: [],
        match: "isbn",
        inLibrary: true,
      },
      {
        id: borrowed.id,
        title: "Der Vorleser",
        authors: ["Bernhard Schlink"],
        match: "title_author",
        inLibrary: false,
        borrowedFrom: { name: "Lena", since: "2020-01-02" },
      },
    ]);
  });

  it("searches by text and cuts long descriptions", async () => {
    const { call } = await setup({ GOOGLE_BOOKS_API_KEY: "test-key" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) =>
        new URL(input).hostname === "www.googleapis.com"
          ? Response.json({
              items: [
                {
                  volumeInfo: {
                    title: "Long",
                    description: "x".repeat(600),
                  },
                },
              ],
            })
          : Response.json({}),
      ),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { data } = await call("look_up_book", { text: "long" });
    const long = data.results.find(
      (r: { title: string }) => r.title === "Long",
    );
    expect(long.outsideText.description).toBe(`${"x".repeat(499)}…`);
  });

  it("cuts a catalogue's texts to what a book takes", async () => {
    const { call } = await setup({ GOOGLE_BOOKS_API_KEY: "test-key" });
    const volumeInfo = {
      title: "t".repeat(5_064),
      subtitle: "s".repeat(600),
      authors: Array.from({ length: 21 }, () => "a".repeat(201)),
      publisher: "p".repeat(300),
      language: "de",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) =>
        Response.json(
          new URL(input).hostname === "www.googleapis.com"
            ? { items: [{ volumeInfo }] }
            : {},
        ),
      ),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { data } = await call("look_up_book", { text: "long" });
    expect(data.results).toEqual([
      {
        title: "t".repeat(500),
        subtitle: "s".repeat(500),
        authors: Array.from({ length: 20 }, () => "a".repeat(200)),
        publisher: "p".repeat(200),
        language: "de",
        known: [],
      },
    ]);
  });

  it("takes an ISBN or a text, and only a real ISBN", async () => {
    const { call } = await setup();
    for (const args of [{}, { isbn: "9783257229530", text: "a" }]) {
      expect((await call("look_up_book", args)).data.error.code).toBe(
        "validation_failed",
      );
    }
    const { data } = await call("look_up_book", { isbn: "../locations" });
    expect(data.error.code).toBe("invalid_isbn");
  });
});

describe("parseTime", () => {
  it("reads h:mm and h:mm:ss", () => {
    expect(parseTime("3:25")).toBe(12_300_000);
    expect(parseTime("3:25:10")).toBe(12_310_000);
    expect(parseTime("0:07")).toBe(420_000);
    expect(parseTime("3:75")).toBeNull();
    expect(parseTime("abc")).toBeNull();
  });
});
