import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { lstat, open, readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { bareBook } from "../../test/books.ts";
import { buildEpub, image } from "../../test/epub.ts";
import { recordedResponse } from "../metadata/fixtures/recorded.ts";

vi.mock("node:fs/promises", { spy: true });

const pdf = new TextEncoder().encode(
  "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n",
);

const pdfAbout = (text: string) =>
  new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);

const calibreOpf = `<?xml version='1.0' encoding='utf-8'?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uuid_id" version="2.0">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
<dc:identifier opf:scheme="calibre" id="calibre_id">3</dc:identifier>
<dc:title>The Two Towers</dc:title>
<dc:creator opf:file-as="Tolkien, J. R. R." opf:role="aut">J. R. R. Tolkien</dc:creator>
<dc:date>1954-11-11T00:00:00+00:00</dc:date>
<dc:language>eng</dc:language>
<meta name="calibre:series" content="The Lord of the Rings"/>
<meta name="calibre:series_index" content="2.0"/>
</metadata>
</package>`;

type Item = {
  key: string;
  files: { path: string; format: string | null; size: number }[];
  book: {
    title: string;
    authors: string[];
    isbns: string[];
    genreId: string | null;
    series: { name: string; position: number | null } | null;
  };
  fromCalibre: boolean;
  importFolder: "ebook" | "audiobook";
  coverUrl: string | null;
  duplicateOf: string | null;
  matches: { book: { id: string }; reason: string }[];
  proposal: "new" | "attach" | "skip";
  bookId: string | null;
  problem: { code: string } | null;
};

type Result = {
  key: string;
  bookId: string | null;
  error: { code: string } | null;
};

beforeEach(() => {
  // No catalogue knows any book.
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const importDir = app.paths.ebookImportDir;
  const put = (path: string, bytes: Uint8Array | string) => {
    const full = join(importDir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, bytes);
  };
  const propose = async (as = token) => {
    const res = await app.request("/api/v1/uploads/import-batch", {
      token: as,
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { items: Item[] }).items;
  };
  const apply = async (items: unknown[]) => {
    const res = await app.request("/api/v1/uploads/import-batch", {
      method: "POST",
      token,
      body: { items },
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { results: Result[] }).results;
  };
  const waiting = async (as = token) => {
    const res = await app.request("/api/v1/uploads/waiting", { token: as });
    return { status: res.status, body: await res.json() };
  };
  const getBook = async (id: string) =>
    (await (await app.request(`/api/v1/books/${id}`, { token })).json()) as {
      title: string;
      subtitle: string | null;
      authors: string[];
      pageCount: number | null;
      sources: string[];
      language: string | null;
      description: string | null;
      publishedYear: number | null;
      isbns: string[];
      coverUrl: string | null;
      genre: { id: string; key: string | null } | null;
      series: { name: string; books: { id: string; position: number }[] };
      files: { format: string }[];
    };
  return { ...app, token, importDir, put, propose, apply, waiting, getBook };
}

/** An EPUB, a PDF, a Calibre book of two formats, and a file the library has. */
async function fill(app: Awaited<ReturnType<typeof setup>>) {
  const owned = buildEpub({ title: "Owned", authors: ["Someone"] });
  const id = await app.upload(app.token, [
    { name: "owned.epub", bytes: owned },
  ]);
  const added = await app.request("/api/v1/books", {
    method: "POST",
    token: app.token,
    body: { title: "Owned", authors: ["Someone"], upload: id },
  });
  const ownedId = ((await added.json()) as { id: string }).id;

  app.put(
    "Loose/Dune.epub",
    buildEpub({
      title: "Dune",
      authors: ["Frank Herbert"],
      cover: { data: await image("png"), type: "image/png" },
    }),
  );
  app.put("Loose/Dune.pdf", pdf);
  app.put(
    "Manual.pdf",
    new TextEncoder().encode("%PDF-1.4\n% manual\n%%EOF\n"),
  );
  app.put(
    "Calibre/J. R. R. Tolkien/The Two Towers (3)/The Two Towers - J. R. R. Tolkien.epub",
    buildEpub({ title: "Two Towers", authors: ["Tolkien"] }),
  );
  app.put(
    "Calibre/J. R. R. Tolkien/The Two Towers (3)/metadata.opf",
    calibreOpf,
  );
  app.put(
    "Calibre/J. R. R. Tolkien/The Two Towers (3)/cover.jpg",
    await image("jpeg", "#204060"),
  );
  app.put("Copy of owned.epub", owned);
  return { ownedId };
}

describe("the e-book batch of the import folder", () => {
  it("is for admins", async () => {
    const app = await setup();
    await app.request("/api/v1/users", {
      method: "POST",
      token: app.token,
      body: {
        name: "Ben",
        email: "ben@example.com",
        password: "password123",
        role: "member",
      },
    });
    const { token } = await app.signIn("ben@example.com", "password123");
    const res = await app.request("/api/v1/uploads/import-batch", {
      token: token ?? "",
    });
    expect(res.status).toBe(403);
    const lookup = await app.request(
      "/api/v1/uploads/import-batch/lookup?key=x.epub",
      { token: token ?? "" },
    );
    expect(lookup.status).toBe(403);
    const post = await app.request("/api/v1/uploads/import-batch", {
      method: "POST",
      token: token ?? "",
      body: { items: [{ key: "x.epub", action: "new" }] },
    });
    expect(post.status).toBe(403);
  });

  it.each(["an EPUB", "Calibre"])(
    "cuts the texts of %s to what a book takes",
    async (source) => {
      const app = await setup();
      const authors = Array.from({ length: 30 }, (_, i) => `Author ${i}`);
      const long = {
        title: "t".repeat(5000),
        authors: ["n".repeat(5000), ...authors],
        description: "d".repeat(50_000),
        series: { name: "s".repeat(5000), position: "1" },
      };
      if (source === "Calibre") {
        app.put("Long/book.pdf", pdf);
        const opf = unzipSync(buildEpub({ ...long, version: 2 }));
        app.put(
          "Long/metadata.opf",
          opf["OEBPS/content.opf"] ?? new Uint8Array(),
        );
      } else {
        app.put("Long/book.epub", buildEpub(long));
      }
      const texts = {
        title: "t".repeat(500),
        authors: ["n".repeat(200), ...authors.slice(0, 19)],
        description: "d".repeat(10_000),
        series: { name: "s".repeat(200) },
      };
      const [item] = await app.propose();
      expect(item?.book).toMatchObject(texts);

      const [result] = await app.apply([{ key: item?.key, action: "new" }]);
      expect(await app.getBook(result?.bookId ?? "")).toMatchObject(texts);
    },
  );

  it("proposes a book for each group of e-books", async () => {
    const app = await setup();
    const { ownedId } = await fill(app);
    // An audiobook's folder is left to the audiobook import.
    copyFixture("01 one.mp3", join(app.importDir, "Talking/01 one.mp3"));
    app.put("Talking/booklet.pdf", pdf);
    app.put(".hidden/secret.epub", buildEpub({ title: "Hidden" }));

    const items = await app.propose();
    expect(items.map((item) => [item.key, item.proposal])).toEqual([
      [
        "Calibre/J. R. R. Tolkien/The Two Towers (3)/The Two Towers - J. R. R. Tolkien.epub",
        "new",
      ],
      ["Copy of owned.epub", "skip"],
      ["Loose/Dune.epub", "new"],
      ["Manual.pdf", "new"],
    ]);
    const [calibre, copy, dune, manual] = items;
    expect(calibre).toMatchObject({
      fromCalibre: true,
      book: {
        title: "The Two Towers",
        authors: ["J. R. R. Tolkien"],
        series: { name: "The Lord of the Rings", position: 2 },
      },
      files: [{ format: "epub" }],
    });
    expect(calibre?.coverUrl).toMatch(
      /^\/api\/v1\/uploads\/import-batch\/cover/,
    );
    expect(copy).toMatchObject({
      duplicateOf: ownedId,
      problem: { code: "duplicate_file" },
    });
    expect(dune).toMatchObject({
      fromCalibre: false,
      book: { title: "Dune", authors: ["Frank Herbert"] },
      files: [
        { path: "Loose/Dune.epub", format: "epub" },
        { path: "Loose/Dune.pdf", format: "pdf" },
      ],
    });
    expect(manual).toMatchObject({
      book: { title: "Manual", authors: [] },
      coverUrl: null,
    });

    const cover = await app.request(calibre?.coverUrl ?? "", {
      token: app.token,
    });
    expect(cover.status).toBe(200);
    expect(cover.headers.get("content-type")).toBe("image/jpeg");
  });

  it("lists the proposals page by page", async () => {
    const app = await setup();
    await fill(app);
    // Sorts before the files of `Loose`, although `Loose` itself comes first.
    app.put("Loose ends/Notes.pdf", pdfAbout("notes"));
    const page = async (query: Record<string, string>) => {
      const res = await app.request(
        `/api/v1/uploads/import-batch?${new URLSearchParams(query)}`,
        { token: app.token },
      );
      return {
        status: res.status,
        body: (await res.json()) as {
          items: Item[];
          nextCursor?: string | null;
        },
      };
    };

    const { body: all } = await page({});
    expect(all).toEqual({ items: expect.any(Array) });
    expect(all.items.map((item) => item.key)).toEqual([
      "Calibre/J. R. R. Tolkien/The Two Towers (3)/The Two Towers - J. R. R. Tolkien.epub",
      "Copy of owned.epub",
      "Loose ends/Notes.pdf",
      "Loose/Dune.epub",
      "Manual.pdf",
    ]);

    const { body: first } = await page({ limit: "3" });
    expect(first.items).toEqual(all.items.slice(0, 3));
    // The first page's files may have left the folder in the meantime.
    await app.apply([{ key: "Loose ends/Notes.pdf", action: "new" }]);
    const { body: second } = await page({
      limit: "3",
      cursor: first.nextCursor ?? "",
    });
    expect(second.items).toEqual(all.items.slice(3));
    expect(second.nextCursor).toBeNull();

    // The folders after the page stay unread.
    vi.mocked(readdir).mockClear();
    await page({ limit: "1" });
    expect(readdir).not.toHaveBeenCalledWith(
      join(app.importDir, "Loose"),
      expect.anything(),
    );

    expect((await page({ limit: "0" })).status).toBe(400);
    expect((await page({ limit: "3", cursor: "x" })).status).toBe(400);
  });

  it("finds an item in its own folder, without reading the others", async () => {
    const app = await setup();
    for (let i = 0; i < 20; i++) {
      app.put(`Authors/Author ${i}/Book/Book ${i}.pdf`, pdfAbout(`book ${i}`));
    }
    vi.mocked(readdir).mockClear();

    const [result] = await app.apply([
      { key: "Authors/Author 7/Book/Book 7.pdf", action: "new" },
    ]);

    expect(result?.error).toBeNull();
    const read = vi.mocked(readdir).mock.calls.map(([path]) => String(path));
    expect(read.filter((path) => path.startsWith(app.importDir))).toEqual(
      ["Authors", "Authors/Author 7", "Authors/Author 7/Book"].map((path) =>
        join(app.importDir, path),
      ),
    );
  });

  describe("with e-books in the audiobooks' import folder", () => {
    const old = "/audiobook/";

    async function setupBoth() {
      const app = await setup();
      const oldDir = app.paths.importDir;
      mkdirSync(join(oldDir, "Shelf"), { recursive: true });
      app.put("Dune.epub", buildEpub({ title: "New Dune" }));
      writeFileSync(
        join(oldDir, "Dune.epub"),
        buildEpub({
          title: "Old Dune",
          cover: { data: await image("jpeg"), type: "image/jpeg" },
        }),
      );
      writeFileSync(join(oldDir, "Shelf/Emma.pdf"), pdf);
      return { ...app, oldDir };
    }

    it("lists them after its own and says where they are", async () => {
      const app = await setupBoth();
      const items = await app.propose();
      expect(
        items.map((item) => [item.key, item.importFolder, item.book.title]),
      ).toEqual([
        ["Dune.epub", "ebook", "New Dune"],
        [`${old}Dune.epub`, "audiobook", "Old Dune"],
        [`${old}Shelf/Emma.pdf`, "audiobook", "Emma"],
      ]);

      const paged: string[] = [];
      let cursor: string | null = "";
      while (cursor !== null) {
        const query = new URLSearchParams({ limit: "1" });
        if (cursor) query.set("cursor", cursor);
        const res = await app.request(`/api/v1/uploads/import-batch?${query}`, {
          token: app.token,
        });
        const page = (await res.json()) as {
          items: Item[];
          nextCursor: string | null;
        };
        paged.push(...page.items.map((item) => item.key));
        cursor = page.nextCursor;
      }
      expect(paged).toEqual(items.map((item) => item.key));
    });

    it("imports the file of the folder that the key names", async () => {
      const app = await setupBoth();
      const cover = await app.request(
        `/api/v1/uploads/import-batch/cover?key=${encodeURIComponent(`${old}Dune.epub`)}`,
        { token: app.token },
      );
      expect(cover.status).toBe(200);

      const [dune, emma] = await app.apply([
        { key: `${old}Dune.epub`, action: "new" },
        { key: `${old}Shelf/Emma.pdf`, action: "new" },
      ]);
      expect((await app.getBook(dune?.bookId ?? "")).title).toBe("Old Dune");
      expect(emma?.error).toBeNull();
      expect(await readdir(app.oldDir)).toEqual([]);
      expect(existsSync(join(app.importDir, "Dune.epub"))).toBe(true);
    });

    it("lists them once when both are one folder", async () => {
      const app = await setup();
      app.put("Dune.epub", buildEpub({ title: "Dune" }));
      symlinkSync(app.importDir, app.paths.importDir);
      expect(
        (await app.propose()).map((item) => [item.key, item.importFolder]),
      ).toEqual([["Dune.epub", "ebook"]]);
    });
  });

  it("takes only what it proposes: nothing of an audiobook, hidden or outside", async () => {
    const app = await setup();
    copyFixture("01 one.mp3", join(app.importDir, "Talking/01 one.mp3"));
    app.put("Talking/booklet.pdf", pdf);
    app.put("Talking/Extras/map.pdf", pdf);
    app.put(".hidden/secret.pdf", pdf);
    app.put("Loose/Dune.pdf", pdf);
    app.put("../Someone/Outside.pdf", pdf);
    symlinkSync(join(app.ebookDir, "Someone"), join(app.importDir, "Linked"));
    const keys = [
      "Talking/booklet.pdf",
      "Talking/Extras/map.pdf",
      ".hidden/secret.pdf",
      "../Someone/Outside.pdf",
      "Loose/../../Someone/Outside.pdf",
      "Loose/../Loose/Dune.pdf",
      "./Loose/Dune.pdf",
      "/Loose/Dune.pdf",
      "Loose//Dune.pdf",
      join(app.ebookDir, "Someone/Outside.pdf"),
      "Linked/Outside.pdf",
      "Loose\0/Dune.pdf",
      "/audiobook/../Someone/Outside.pdf",
      "/audiobook//Loose/Dune.pdf",
      "/audiobook/",
      "Loose/Dune.pdf/x.pdf",
      "Loose",
    ];

    const results = await app.apply(
      keys.map((key) => ({ key, action: "new" })),
    );
    expect(results.map((r) => [r.key, r.error?.code])).toEqual(
      keys.map((key) => [key, "not_found"]),
    );
    for (const key of keys) {
      const cover = await app.request(
        `/api/v1/uploads/import-batch/cover?key=${encodeURIComponent(key)}`,
        { token: app.token },
      );
      expect(cover.status).toBe(404);
    }
    expect(existsSync(join(app.ebookDir, "Someone/Outside.pdf"))).toBe(true);
  });

  it("proposes to attach files to the book they match", async () => {
    const app = await setup();
    const book = bareBook(app.db, {
      title: "Dune",
      authors: ["Frank Herbert"],
    });
    app.put(
      "Dune.epub",
      buildEpub({ title: "Dune", authors: ["Frank Herbert"] }),
    );
    const [item] = await app.propose();
    expect(item).toMatchObject({
      proposal: "attach",
      bookId: book,
      matches: [{ book: { id: book }, reason: "title_author" }],
    });

    const [result] = await app.apply([
      { key: "Dune.epub", action: "attach", bookId: book },
    ]);
    expect(result).toEqual({ key: "Dune.epub", bookId: book, error: null });
    expect((await app.getBook(book)).files).toMatchObject([{ format: "epub" }]);
    expect(existsSync(join(app.importDir, "Dune.epub"))).toBe(false);
  });

  it("proposes a new book beside one that may be another volume", async () => {
    const app = await setup();
    const authors = ["Eiichiro Oda"];
    const first = bareBook(app.db, { title: "One Piece", authors });
    app.put("1.epub", buildEpub({ title: "One Piece", authors }));
    await app.apply([{ key: "1.epub", action: "attach", bookId: first }]);
    const volume = buildEpub({ title: "One Piece (Band 2)", authors });
    app.put("2.epub", volume);
    const proposed = async () => (await app.propose())[0];
    expect(await proposed()).toMatchObject({
      proposal: "new",
      bookId: null,
      problem: null,
      matches: [{ book: { id: first }, reason: "title_author" }],
    });

    const second = bareBook(app.db, { title: "One Piece (Band 2)", authors });
    expect(await proposed()).toMatchObject({
      proposal: "attach",
      bookId: second,
      matches: [{ book: { id: second } }, { book: { id: first } }],
    });

    await app.apply([{ key: "2.epub", action: "attach", bookId: second }]);
    app.put("again.epub", volume);
    expect(await proposed()).toMatchObject({
      proposal: "skip",
      problem: { code: "duplicate_file" },
    });
  });

  it("proposes to attach files to the book their brackets name the series of", async () => {
    const app = await setup();
    const book = bareBook(app.db, {
      title: "The Mistake",
      authors: ["Elle Kennedy"],
    });
    app.put(
      "2.epub",
      buildEpub({
        title: "The Mistake (Off-Campus Book 2)",
        authors: ["Kennedy, Elle"],
      }),
    );
    expect(await app.propose()).toMatchObject([
      { proposal: "attach", bookId: book },
    ]);
  });

  it("skips a match that has a file of the format already", async () => {
    const app = await setup();
    const { ownedId } = await fill(app);
    app.put(
      "Owned.epub",
      buildEpub({ title: "Owned", authors: ["Someone"], language: "de" }),
    );
    const item = (await app.propose()).find((i) => i.key === "Owned.epub");
    expect(item).toMatchObject({
      proposal: "skip",
      bookId: null,
      matches: [{ book: { id: ownedId } }],
      problem: { code: "format_exists" },
    });
  });

  it("adds new books with their files and empties the import folder", async () => {
    const app = await setup();
    await fill(app);
    const calibreKey =
      "Calibre/J. R. R. Tolkien/The Two Towers (3)/The Two Towers - J. R. R. Tolkien.epub";
    const results = await app.apply([
      { key: calibreKey, action: "new" },
      { key: "Loose/Dune.epub", action: "new" },
    ]);
    expect(results.map((r) => r.error)).toEqual([null, null]);
    const [towers, dune] = results.map((r) => r.bookId ?? "");

    const two = await app.getBook(towers ?? "");
    expect(two).toMatchObject({
      title: "The Two Towers",
      authors: ["J. R. R. Tolkien"],
      language: "en",
      publishedYear: 1954,
      series: {
        name: "The Lord of the Rings",
        books: [{ id: towers, position: 2 }],
      },
      files: [{ format: "epub" }],
    });
    expect(two.coverUrl).not.toBeNull();
    // Calibre's folders go with the book; the library's own files stay.
    expect(existsSync(join(app.importDir, "Calibre"))).toBe(false);

    const both = await app.getBook(dune ?? "");
    expect(both.files.map((f) => f.format).sort()).toEqual(["epub", "pdf"]);
    expect(both.coverUrl).not.toBeNull();
    expect(existsSync(join(app.importDir, "Loose"))).toBe(false);

    expect((await app.propose()).map((i) => i.key)).toEqual([
      "Copy of owned.epub",
      "Manual.pdf",
    ]);
  });

  it("adds a new book with the details the client sends", async () => {
    const app = await setup();
    await fill(app);
    const cover = await image("jpeg", "#a03020");
    vi.stubGlobal("fetch", async (input: string | URL | Request) =>
      String(input instanceof Request ? input.url : input).startsWith(
        "https://covers.openlibrary.org/",
      )
        ? new Response(cover, { headers: { "content-type": "image/jpeg" } })
        : new Response(null, { status: 404 }),
    );
    const key =
      "Calibre/J. R. R. Tolkien/The Two Towers (3)/The Two Towers - J. R. R. Tolkien.epub";
    const [result] = await app.apply([
      {
        key,
        action: "new",
        details: {
          title: "The Two Towers",
          subtitle: "Being the Second Part of The Lord of the Rings",
          authors: ["John Ronald Reuel Tolkien"],
          pageCount: 352,
          publishedYear: 1954,
          seriesName: "The Lord of the Rings",
          seriesPosition: 2,
          coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
          sources: ["openlibrary"],
        },
      },
    ]);
    expect(result?.error).toBeNull();
    const book = await app.getBook(result?.bookId ?? "");
    expect(book).toMatchObject({
      title: "The Two Towers",
      subtitle: "Being the Second Part of The Lord of the Rings",
      authors: ["John Ronald Reuel Tolkien"],
      pageCount: 352,
      language: null,
      sources: ["openlibrary"],
      series: { name: "The Lord of the Rings" },
      files: [{ format: "epub" }],
    });
    expect(book.coverUrl).not.toBeNull();
    expect(existsSync(join(app.importDir, "Calibre"))).toBe(false);
  });

  it("gives a new book the genre its files name, Calibre's before the EPUB's", async () => {
    const app = await setup();
    app.put("book.epub", buildEpub({ title: "A", subjects: ["Fantasy"] }));
    app.put(
      "calibre/book.epub",
      buildEpub({ title: "C", subjects: ["Fantasy"] }),
    );
    app.put(
      "calibre/metadata.opf",
      calibreOpf.replace(
        "</metadata>",
        "<dc:subject>Historical Fiction</dc:subject></metadata>",
      ),
    );
    app.put("unclear.epub", buildEpub({ title: "B", subjects: ["Dragons"] }));
    const items = await app.propose();
    const genreOf = async (key: string) => {
      const item = items.find((found) => found.key === key);
      const [result] = await app.apply([{ key, action: "new" }]);
      const { genre } = await app.getBook(result?.bookId ?? "");
      expect(item?.book).toMatchObject({ genreId: genre?.id ?? null });
      expect(item?.book).not.toHaveProperty("categories");
      return genre?.key ?? null;
    };
    expect(await genreOf("book.epub")).toBe("fantasy");
    expect(await genreOf("calibre/book.epub")).toBe("historical-novel");
    expect(await genreOf("unclear.epub")).toBeNull();
  });

  it("gives a new book the genre the client sends", async () => {
    const app = await setup();
    app.put("a.epub", buildEpub({ title: "A", subjects: ["Fantasy"] }));
    app.put("b.epub", buildEpub({ title: "B", subjects: ["Crime"] }));
    const [a] = await app.propose();
    const [result] = await app.apply([
      {
        key: "b.epub",
        action: "new",
        details: { title: "B", genreId: a?.book.genreId },
      },
    ]);
    expect((await app.getBook(result?.bookId ?? "")).genre?.key).toBe(
      "fantasy",
    );
  });

  describe("books without an ISBN of their own", () => {
    const isbn = "9783257229530";
    const vorleser = {
      title: "Der Vorleser (German Edition)",
      authors: ["Schlink, Bernhard"],
      language: "de",
      date: "2009-01-01",
    };

    /** The catalogues answer as recorded; gives the addresses they were asked at. */
    function answerAsRecorded() {
      const asked: string[] = [];
      vi.stubGlobal("fetch", async (input: string | URL) => {
        const url = new URL(input);
        asked.push(url.pathname);
        const { status, body, contentType } = recordedResponse(url);
        return new Response(body, {
          status,
          headers: { "content-type": contentType },
        });
      });
      return asked;
    }

    const lookUp = async (
      app: Awaited<ReturnType<typeof setup>>,
      key: string,
    ) =>
      app.request(
        `/api/v1/uploads/import-batch/lookup?key=${encodeURIComponent(key)}`,
        { token: app.token },
      );

    it("take the ISBN printed in the text, and what the file leaves out", async () => {
      const app = await setup();
      answerAsRecorded();
      app.put(
        "book.epub",
        buildEpub({ ...vorleser, text: `<p>ISBN ${isbn}</p>` }),
      );
      expect((await app.propose())[0]?.book.isbns).toEqual([]);
      const [result] = await app.apply([{ key: "book.epub", action: "new" }]);
      expect(await app.getBook(result?.bookId ?? "")).toMatchObject({
        title: vorleser.title,
        publishedYear: 2009,
        pageCount: 206,
        isbns: [isbn],
      });
    });

    it("take what a sure match by title and author adds, but nothing of its edition", async () => {
      const app = await setup();
      answerAsRecorded();
      const { date: _, ...undated } = vorleser;
      app.put(
        "book.epub",
        buildEpub({ ...undated, text: `<p>${"Wort ".repeat(6000)}</p>` }),
      );
      const [result] = await app.apply([{ key: "book.epub", action: "new" }]);
      expect(await app.getBook(result?.bookId ?? "")).toMatchObject({
        title: vorleser.title,
        publishedYear: 1997,
        pageCount: 20,
        isbns: [],
        genre: { key: "novel" },
      });
    });

    it("keep the genre their files name", async () => {
      const app = await setup();
      answerAsRecorded();
      app.put("book.epub", buildEpub({ ...vorleser, subjects: ["Klassiker"] }));
      const [result] = await app.apply([{ key: "book.epub", action: "new" }]);
      expect(await app.getBook(result?.bookId ?? "")).toMatchObject({
        genre: { key: "classic" },
        sources: expect.arrayContaining(["dnb"]),
      });
    });

    it("stay as the file has them when no match is sure", async () => {
      const app = await setup();
      answerAsRecorded();
      app.put("book.epub", buildEpub({ ...vorleser, authors: ["Another"] }));
      const [result] = await app.apply([{ key: "book.epub", action: "new" }]);
      expect(await app.getBook(result?.bookId ?? "")).toMatchObject({
        title: vorleser.title,
        isbns: [],
        sources: [],
      });
    });

    it("are not looked for by a file name alone", async () => {
      const app = await setup();
      const asked = answerAsRecorded();
      app.put("Tax return.pdf", pdf);
      const [result] = await app.apply([
        { key: "Tax return.pdf", action: "new" },
      ]);
      expect(result?.error).toBeNull();
      expect(asked).toEqual([]);
    });

    it("can be looked up, to show a match or what to choose from", async () => {
      const app = await setup();
      answerAsRecorded();
      app.put("sure.epub", buildEpub(vorleser));
      app.put("unsure.epub", buildEpub({ ...vorleser, authors: ["Another"] }));
      app.put(
        "printed.epub",
        buildEpub({ ...vorleser, text: `<p>ISBN ${isbn}</p>` }),
      );

      const sure = await (await lookUp(app, "sure.epub")).json();
      expect(sure).toMatchObject({
        foundBy: "title_author",
        match: { title: "Der Vorleser", pageCount: null, matches: [] },
      });
      expect(sure.candidates.length).toBeGreaterThan(3);
      const unsure = await (await lookUp(app, "unsure.epub")).json();
      expect(unsure).toMatchObject({ foundBy: null, match: null });
      expect(unsure.candidates.length).toBeGreaterThan(3);
      expect(await (await lookUp(app, "printed.epub")).json()).toMatchObject({
        foundBy: "printed_isbn",
        match: { isbn13: isbn },
        candidates: [],
      });
      expect((await lookUp(app, "gone.epub")).status).toBe(404);
    });

    it("cannot be looked up while the catalogues are away", async () => {
      const app = await setup();
      app.put("book.epub", buildEpub(vorleser));
      const res = await lookUp(app, "book.epub");
      expect(res.status).toBe(502);
      expect(await res.json()).toMatchObject({
        error: { code: "metadata_unavailable" },
      });
    });

    it("leave out an ISBN of another book when title and author lead to theirs", async () => {
      const app = await setup();
      answerAsRecorded();
      app.put("book.epub", buildEpub({ ...vorleser, isbn: "9780140328721" }));
      expect(await (await lookUp(app, "book.epub")).json()).toMatchObject({
        foundBy: "title_author",
        doubtfulIsbns: [{ isbn: "9780140328721", title: "Fantastic Mr. Fox" }],
      });
      const [result] = await app.apply([{ key: "book.epub", action: "new" }]);
      const book = await app.getBook(result?.bookId ?? "");
      expect(book.isbns).toEqual([]);
      expect(book.sources).toEqual(
        expect.arrayContaining(["openlibrary", "dnb"]),
      );
    });

    it("keep a doubtful ISBN when nothing better is found", async () => {
      const app = await setup();
      answerAsRecorded();
      app.put(
        "book.epub",
        buildEpub({
          title: "Der Vorleser",
          authors: ["Someone Else"],
          isbn: "9780140328721",
        }),
      );
      const [result] = await app.apply([{ key: "book.epub", action: "new" }]);
      const book = await app.getBook(result?.bookId ?? "");
      expect(book.isbns).toEqual(["9780140328721"]);
      expect(book.description).toBeNull();
    });

    it("take the ISBN of the edition the user picked in place of a wrong one", async () => {
      const app = await setup();
      app.put("book.epub", buildEpub({ ...vorleser, isbn: "9780140328721" }));
      const [result] = await app.apply([
        {
          key: "book.epub",
          action: "new",
          details: { title: "Der Vorleser", isbns: ["3-257-22953-4"] },
        },
      ]);
      expect((await app.getBook(result?.bookId ?? "")).isbns).toEqual([isbn]);
    });

    it("stay apart from the library's book that a wrong ISBN leads to", async () => {
      const app = await setup();
      answerAsRecorded();
      bareBook(app.db, {
        title: "Fantastic Mr. Fox",
        authors: ["Roald Dahl"],
        isbns: ["9780140328721"],
      });
      const wrong = { ...vorleser, isbn: "9780140328721" };
      app.put("looked-up.epub", buildEpub(wrong));
      app.put("described.epub", buildEpub({ ...wrong, date: "2010-01-01" }));
      const items = await app.propose();
      expect(items).toHaveLength(2);
      for (const item of items) {
        expect(item).toMatchObject({
          proposal: "new",
          matches: [],
          book: { isbns: [] },
        });
      }
      const results = await app.apply([
        { key: "looked-up.epub", action: "new" },
        {
          key: "described.epub",
          action: "new",
          details: { title: "Der Vorleser" },
        },
      ]);
      expect(results).toHaveLength(2);
      for (const { bookId, error } of results) {
        expect(error).toBeNull();
        expect((await app.getBook(bookId ?? "")).isbns).toEqual([]);
      }
    });

    it("go to the library's book with their ISBN when only the author fits", async () => {
      const app = await setup();
      const owned = bareBook(app.db, {
        title: "The Reader",
        authors: ["Bernhard Schlink"],
        isbns: [isbn],
      });
      app.put("book.epub", buildEpub({ ...vorleser, isbn }));
      const [item] = await app.propose();
      expect(item).toMatchObject({
        proposal: "attach",
        bookId: owned,
        book: { isbns: [isbn] },
      });
    });

    it("go to the library's book with a printed ISBN, if its title fits", async () => {
      const app = await setup();
      const owned = bareBook(app.db, {
        title: "Der Vorleser: Roman",
        isbns: [isbn],
      });
      bareBook(app.db, {
        title: "Fantastic Mr. Fox",
        isbns: ["9780140328721"],
      });
      app.put(
        "book.epub",
        buildEpub({
          ...vorleser,
          text: `<p>ISBN 9780140328721</p><p>ISBN ${isbn}</p>`,
        }),
      );
      const [item] = await app.propose();
      expect(item).toMatchObject({ proposal: "attach", bookId: owned });
      expect(item?.matches).toHaveLength(1);
    });
  });

  it("refuses details without a title", async () => {
    const app = await setup();
    await fill(app);
    const res = await app.request("/api/v1/uploads/import-batch", {
      method: "POST",
      token: app.token,
      body: {
        items: [{ key: "Manual.pdf", action: "new", details: { title: " " } }],
      },
    });
    expect(res.status).toBe(400);
  });

  it("leaves what fails in the import folder, with its reason", async () => {
    const app = await setup();
    await fill(app);
    app.put("Broken.epub", "not an e-book at all");
    const [broken] = (await app.propose()).filter(
      (i) => i.key === "Broken.epub",
    );
    expect(broken).toMatchObject({
      proposal: "skip",
      files: [{ path: "Broken.epub", format: null }],
      problem: { code: "unreadable_file" },
    });

    const results = await app.apply([
      { key: "Copy of owned.epub", action: "new" },
      { key: "Broken.epub", action: "new" },
      { key: "Gone.epub", action: "new" },
      { key: "Manual.pdf", action: "new" },
    ]);
    expect(results.map((r) => [r.key, r.error?.code ?? null])).toEqual([
      ["Copy of owned.epub", "duplicate_file"],
      ["Broken.epub", "unreadable_file"],
      ["Gone.epub", "not_found"],
      ["Manual.pdf", null],
    ]);
    expect(existsSync(join(app.importDir, "Copy of owned.epub"))).toBe(true);
    expect(existsSync(join(app.importDir, "Broken.epub"))).toBe(true);
    expect(existsSync(join(app.importDir, "Manual.pdf"))).toBe(false);

    const res = await app.request("/api/v1/books?limit=50", {
      token: app.token,
    });
    const titles = (
      (await res.json()) as { items: { title: string }[] }
    ).items.map((b) => b.title);
    expect(titles.sort()).toEqual(["Manual", "Owned"]);
  });
});

describe("what waits in the import folders", () => {
  const audio = "no audio, which only opening it would tell";

  it("counts by file names, for admins", async () => {
    const app = await setup();
    app.put("Dune.epub", "");
    app.put("Dune.pdf", "");
    app.put("Shelf/Emma.pdf", "");
    app.put("Calibre/The Two Towers (3)/The Two Towers.epub", "");
    app.put("Calibre/The Two Towers (3)/Towers.pdf", "");
    app.put("Calibre/The Two Towers (3)/metadata.opf", "");
    app.put("notes.txt", "");
    app.put(".hidden/secret.epub", "");
    for (const track of ["01 one.mp3", "02 two.mp3"]) {
      copyFixture("01 one.mp3", join(app.paths.importDir, "Momo", track));
    }
    expect(await app.waiting()).toEqual({
      status: 200,
      body: { ebooks: 3, audiobooks: 1 },
    });

    await app.request("/api/v1/users", {
      method: "POST",
      token: app.token,
      body: { name: "Ben", email: "ben@example.com", password: "password123" },
    });
    const { token } = await app.signIn("ben@example.com", "password123");
    expect((await app.waiting(token ?? "")).status).toBe(403);
  });

  it("lists each folder once and opens no file", async () => {
    const app = await setup();
    const { importDir } = app.paths;
    const putAudio = (path: string, content = audio) => {
      mkdirSync(dirname(join(importDir, path)), { recursive: true });
      writeFileSync(join(importDir, path), content);
    };
    app.put("Shelf/Emma.pdf", "");
    putAudio("Single.m4b");
    putAudio("Novels/Persuasion.epub", "");
    putAudio("Ann/Saga/One/01.mp3");
    putAudio("Ann/Saga/Two/CD 1/01.mp3");
    putAudio("Ann/Saga/Two/CD 2/01.mp3");
    putAudio("Ann/Saga/Two/cover.jpg");

    const disk = [readdir, open, readFile, stat, lstat].map((asked) =>
      vi.mocked(asked).mockClear(),
    );
    expect((await app.waiting()).body).toEqual({ ebooks: 2, audiobooks: 3 });

    const [listed, ...opened] = disk.map(({ mock }) =>
      mock.calls.map(([path]) => resolve(String(path))).sort(),
    );
    expect(listed).toEqual(
      [
        app.importDir,
        join(app.importDir, "Shelf"),
        importDir,
        join(importDir, "Novels"),
        ...["", "Saga", "Saga/One", "Saga/Two", "Saga/Two/CD 1"].map((path) =>
          join(importDir, "Ann", path),
        ),
        join(importDir, "Ann/Saga/Two/CD 2"),
      ].sort(),
    );
    expect(opened.flat()).toEqual([]);
  });

  it("is nothing without the folders, or when they cannot be listed", async () => {
    const app = await setup();
    const nothing = { status: 200, body: { ebooks: 0, audiobooks: 0 } };
    expect(await app.waiting()).toEqual(nothing);
    for (const folder of [app.importDir, app.paths.importDir]) {
      mkdirSync(dirname(folder), { recursive: true });
      writeFileSync(folder, "a file in the folder's place");
    }
    expect(await app.waiting()).toEqual(nothing);
  });

  it("counts an e-book once when both are one folder", async () => {
    const app = await setup();
    app.put("Dune.epub", "");
    app.put("Momo/01.mp3", audio);
    symlinkSync(app.importDir, app.paths.importDir);
    expect((await app.waiting()).body).toEqual({ ebooks: 1, audiobooks: 1 });
  });
});
