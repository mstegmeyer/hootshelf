import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import {
  defaultPatterns,
  type FilePatterns,
  patternLayouts,
} from "@hootshelf/core";
import { eq } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { book, bookFile, meta, user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { buildEpub, buildPdf, image } from "../../test/epub.ts";
import { stopBeforeCommit } from "../../test/stop.ts";
import { readEpub } from "../books/epub.ts";
import { removeBooks } from "../books/remove.ts";
import { storeFilePatterns } from "../file-patterns/service.ts";
import {
  pendingEntries,
  recordPending,
  recoverReplacements,
} from "../files/replacements.ts";
import { holdName, inTurn } from "../files/turns.ts";
import { recordedResponse } from "../metadata/fixtures/recorded.ts";
import { readEbookFile, storeEbook } from "./store.ts";

/** What the next call of an operation waits for. */
const holds = vi.hoisted(() => new Map<string, () => Promise<void>>());
vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  const holdable =
    <A extends unknown[]>(
      name: string,
      run: (...args: A) => Promise<unknown>,
    ) =>
    async (...args: A) => {
      const wait = holds.get(name);
      holds.delete(name);
      await wait?.();
      return run(...args);
    };
  return {
    ...real,
    copyFile: holdable("copyFile", real.copyFile),
    rename: holdable("rename", real.rename),
  };
});

vi.mock("../files/turns.ts", { spy: true });

type BookFile = {
  id: string;
  format: string;
  size: number;
  url: string;
  path: string;
  isProtected: boolean;
  missing: boolean;
  createdAt: number;
};
type Book = {
  id: string;
  title: string;
  coverUrl: string | null;
  copies: unknown[];
  files: BookFile[];
};

async function setup(app = createTestApp()) {
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return { status: res.status, body: await res.json() };
  };
  /** A raw response, for files and images. */
  const get = (url: string, signedIn = true) =>
    app.request(url, signedIn ? { token } : {});
  const send = async (
    path: string,
    bytes: Uint8Array,
    name = "book.epub",
    method = "POST",
  ) => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)]), name);
    const res = await app.app.request(`/api/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    return { status: res.status, body: await res.json() };
  };
  const putCover = async (bookId: string, color?: string) =>
    send(`/books/${bookId}/cover`, await image("png", color), "c.png", "PUT");
  /** Uploads a file and reads what it holds, as the add dialog does. */
  const stage = async (bytes: Uint8Array, name = "book.epub") => {
    let id: string;
    try {
      id = await app.upload(token, [{ name, bytes }]);
    } catch (error) {
      const { status, body } = error as { status: number; body: unknown };
      return { status, body };
    }
    const res = await call(`/uploads/${id}`);
    if (res.status !== 200) return res;
    return { status: res.status, body: { id, ...res.body.contents } };
  };
  /** Uploads a file and gives it to the book. */
  const attach = async (
    bookId: string,
    bytes: Uint8Array,
    replace?: boolean,
  ) => {
    const upload = await app.upload(token, [{ name: "book.pdf", bytes }]);
    return call(`/books/${bookId}/files`, "POST", { upload, replace });
  };
  /** Uploads and confirms in one go, as the add dialog does. */
  const addFile = async (bytes: Uint8Array, input: Record<string, unknown>) => {
    const staged = await stage(bytes);
    if (staged.status !== 200) return staged;
    return call("/books", "POST", { ...input, upload: staged.body.id });
  };
  const onDisk = (path: string) => join(app.ebookDir, path);
  const titles = async (query = "") =>
    (await call(`/books?${query}`)).body.items.map((b: Book) => b.title);
  return {
    app,
    token,
    call,
    get,
    send,
    stage,
    attach,
    putCover,
    addFile,
    onDisk,
    titles,
  };
}

/** Answers lookups with the recorded catalogue data. */
const recordedCatalogues = async (url: string | URL | Request) => {
  const { body, contentType } = recordedResponse(new URL(String(url)));
  return new Response(body, { headers: { "content-type": contentType } });
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("uploading an EPUB", () => {
  it("previews the file's metadata without saving anything", async () => {
    const { titles, get, stage } = await setup();
    const epub = buildEpub({
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
      language: "en",
      cover: { data: await image("png"), type: "image/png" },
    });
    const res = await stage(epub);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      format: "epub",
      size: epub.length,
      isProtected: false,
      candidate: {
        title: "The Name of the Rose",
        authors: ["Umberto Eco"],
        language: "en",
        isbn13: null,
        coverUrl: null,
        sources: ["epub"],
      },
      coverUrl: `/api/v1/uploads/${res.body.id}/cover`,
    });
    const cover = await get(res.body.coverUrl);
    expect(cover.status).toBe(200);
    expect(await titles()).toEqual([]);
  });

  it("completes the file's metadata from the catalogues by its ISBN", async () => {
    vi.stubGlobal("fetch", vi.fn(recordedCatalogues));
    const { stage } = await setup();
    const res = await stage(
      buildEpub({ title: "Fantastic Mr Fox", isbn: "0-14-032872-6" }),
    );
    expect(res.body.candidate).toMatchObject({
      isbn13: "9780140328721",
      title: "Fantastic Mr Fox",
      authors: ["Roald Dahl"],
      pageCount: 96,
      sources: ["epub", "openlibrary"],
    });
    expect(res.body.candidate.coverUrl).toMatch(/^https:/);
  });

  it("stores the confirmed book in the e-book folder with the metadata written in", async () => {
    const { addFile, onDisk, call, titles } = await setup();
    const res = await addFile(
      buildEpub({ title: "Name of the Rose", authors: ["U. Eco"] }),
      {
        title: "The Name of the Rose",
        authors: ["Umberto Eco"],
        sources: ["epub"],
      },
    );
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      sources: ["epub"],
      copies: [],
      files: [
        {
          format: "epub",
          path: "Eco, Umberto/The Name of the Rose.epub",
          isProtected: false,
          missing: false,
        },
      ],
    });
    const stored = readFileSync(onDisk(res.body.files[0].path));
    expect(res.body.files[0].size).toBe(stored.length);
    expect(readEpub(stored)).toMatchObject({
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
    });
    expect(await titles()).toEqual(["The Name of the Rose"]);
    expect(await titles("format=ebook")).toEqual(["The Name of the Rose"]);
    expect(await titles("format=print")).toEqual([]);
    expect((await call("/books/summary")).body.books).toBe(1);
  });

  it("takes the EPUB's cover and leaves it in the file as it is", async () => {
    const { addFile, onDisk } = await setup();
    const png = await image("png");
    const res = await addFile(
      buildEpub({ title: "Momo", cover: { data: png, type: "image/png" } }),
      { title: "Momo", authors: ["Michael Ende"] },
    );
    expect(res.body.coverUrl).not.toBeNull();
    const stored = readEpub(readFileSync(onDisk(res.body.files[0].path)));
    expect(stored.cover).toEqual(png);
  });

  it("writes the book's cover into an EPUB added to a book that has one", async () => {
    const { call, putCover, onDisk, attach } = await setup();
    const book = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body as Book;
    await putCover(book.id);

    const res = await attach(book.id, buildEpub({ title: "Dune" }));
    expect(res.status).toBe(201);
    const cover = readEpub(readFileSync(onDisk(res.body.files[0].path))).cover;
    expect(cover?.subarray(0, 2)).toEqual(new Uint8Array([0xff, 0xd8]));
  });

  it("keeps a copy-protected EPUB as it is and marks it", async () => {
    const { addFile, onDisk } = await setup();
    const epub = buildEpub({
      title: "Locked",
      authors: ["A. Author"],
      encryption: "drm",
    });
    const res = await addFile(epub, { title: "Unlocked", authors: ["B"] });
    expect(res.body.files).toMatchObject([
      { isProtected: true, path: "B/Unlocked.epub" },
    ]);
    expect(readFileSync(onDisk(res.body.files[0].path))).toEqual(
      Buffer.from(epub),
    );
  });

  it("refuses a file that is already in the library", async () => {
    const { addFile, onDisk, stage } = await setup();
    const epub = buildEpub({ title: "Dune" });
    const first = await addFile(epub, {
      title: "Dune",
      authors: ["Frank Herbert"],
    });
    const duplicate = { code: "duplicate_file", bookId: first.body.id };

    const again = await stage(epub);
    expect(again.status).toBe(409);
    expect(again.body.error).toMatchObject(duplicate);
    // The stored file has the metadata written in, and is refused as well.
    const stored = readFileSync(onDisk(first.body.files[0].path));
    expect(stored).not.toEqual(Buffer.from(epub));
    expect((await stage(stored)).body.error).toMatchObject(duplicate);
  });

  it("refuses a file that is no readable EPUB or PDF", async () => {
    const { stage } = await setup();
    const res = await stage(new TextEncoder().encode("hello"));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("unreadable_file");
  });
});

describe("uploading a PDF", () => {
  it("stores the file as it is under the book the user identified", async () => {
    const { call, onDisk, stage } = await setup();
    const pdf = buildPdf();
    const staged = await stage(pdf, "scan.pdf");
    expect(staged.body).toMatchObject({
      format: "pdf",
      candidate: null,
      coverUrl: null,
      isProtected: false,
    });
    const res = await call("/books", "POST", {
      title: "Middlemarch",
      authors: ["George Eliot"],
      upload: staged.body.id,
    });
    expect(res.body.files).toMatchObject([
      { format: "pdf", path: "Eliot, George/Middlemarch.pdf" },
    ]);
    expect(readFileSync(onDisk(res.body.files[0].path))).toEqual(
      Buffer.from(pdf),
    );
  });

  it("refuses an expired or unknown upload", async () => {
    const { call } = await setup();
    const res = await call("/books", "POST", {
      title: "X",
      upload: "00000000-0000-0000-0000-000000000000.pdf",
    });
    expect(res.status).toBe(404);
    expect((await call("/books")).body.total).toBe(0);
  });
});

describe("attaching to known books", () => {
  it("names the book with the same ISBN in matches and attaches the file to it", async () => {
    vi.stubGlobal("fetch", vi.fn(recordedCatalogues));
    const { call, stage } = await setup();
    const known = (
      await call("/books", "POST", {
        title: "Der Vorleser",
        authors: ["Bernhard Schlink"],
        isbns: ["9783257229530"],
        copy: {},
      })
    ).body as Book;
    const staged = await stage(
      buildEpub({ title: "The Reader", isbn: "9783257229530" }),
    );
    expect(staged.body.candidate.matches).toMatchObject([
      {
        book: { id: known.id, title: "Der Vorleser" },
        reason: "isbn",
        copies: [{}],
        files: [],
        borrowed: null,
        reading: null,
      },
    ]);

    const res = await call(`/books/${known.id}/files`, "POST", {
      upload: staged.body.id,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: known.id,
      copies: [{}],
      files: [
        {
          format: "epub",
          path: "Schlink, Bernhard/Der Vorleser.epub",
        },
      ],
    });
  });

  it("moves a wishlist book into the library", async () => {
    vi.stubGlobal("fetch", vi.fn(recordedCatalogues));
    const { call, stage, titles } = await setup();
    const wanted = (
      await call("/books", "POST", {
        title: "Piranesi",
        authors: ["Susanna Clarke"],
        isbns: ["9781635575637"],
        wantToRead: true,
      })
    ).body as Book;
    expect(await titles()).toEqual([]);
    const wishlist = () => call("/reading/want?reach=wishlist");
    expect((await wishlist()).body.total).toBe(1);

    const staged = await stage(
      buildEpub({ title: "Piranesi", isbn: "9781635575637" }),
    );
    expect(staged.body.candidate.matches).toMatchObject([
      {
        book: { id: wanted.id },
        reason: "isbn",
        copies: [],
        reading: { status: "want" },
      },
    ]);

    const res = await call(`/books/${wanted.id}/files`, "POST", {
      upload: staged.body.id,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: wanted.id });
    expect(await titles()).toEqual(["Piranesi"]);
    expect((await wishlist()).body.total).toBe(0);
    expect((await call("/reading/want?reach=within")).body.total).toBe(1);
  });

  it("matches a file without ISBN by title and author", async () => {
    const { call, stage } = await setup();
    const known = (
      await call("/books", "POST", {
        title: "Stoner",
        authors: ["John Williams"],
        copy: {},
      })
    ).body as Book;
    const staged = await stage(
      buildEpub({ title: "stoner.", authors: [" JOHN WILLIAMS "] }),
    );
    expect(staged.body.candidate.matches).toMatchObject([
      {
        book: { id: known.id, title: "Stoner" },
        reason: "title_author",
        copies: [{}],
        files: [],
      },
    ]);

    const res = await call(`/books/${known.id}/files`, "POST", {
      upload: staged.body.id,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: known.id });
    expect(res.body.files).toHaveLength(1);
  });

  it("shows existing files in matches and replaces when asked", async () => {
    vi.stubGlobal("fetch", vi.fn(recordedCatalogues));
    const { call, stage, attach } = await setup();
    const book = (
      await call("/books", "POST", {
        title: "Dune",
        authors: ["Frank Herbert"],
        isbns: ["9780441172719"],
        copy: {},
      })
    ).body as Book;
    const first = (
      await attach(book.id, buildEpub({ title: "Dune", text: "first" }))
    ).body as Book;

    const staged = await stage(
      buildEpub({ title: "Dune", text: "second", isbn: "9780441172719" }),
    );
    expect(staged.body.candidate.matches).toMatchObject([
      {
        book: { id: book.id },
        reason: "isbn",
        files: [{ id: first.files[0]?.id, format: "epub" }],
      },
    ]);

    const refused = await call(`/books/${book.id}/files`, "POST", {
      upload: staged.body.id,
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({
      code: "format_exists",
      bookId: book.id,
    });

    const replaced = await call(`/books/${book.id}/files`, "POST", {
      upload: staged.body.id,
      replace: true,
    });
    expect(replaced.status).toBe(201);
    expect(replaced.body.files).toHaveLength(1);
  });
});

describe("one file per format", () => {
  it("asks before replacing and then replaces", async () => {
    const { call, onDisk, attach } = await setup();
    const book = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body as Book;
    const first = await attach(book.id, buildPdf("first"));
    expect(first.status).toBe(201);

    const second = await attach(book.id, buildPdf("second"));
    expect(second.status).toBe(409);
    expect(second.body.error).toMatchObject({
      code: "format_exists",
      bookId: book.id,
    });

    const replaced = await attach(book.id, buildPdf("second"), true);
    expect(replaced.status).toBe(201);
    expect(replaced.body.files).toHaveLength(1);
    expect(
      readFileSync(onDisk(replaced.body.files[0].path), "latin1"),
    ).toContain("second");
    expect(readdirSync(onDisk("Unknown author"))).toEqual(["Dune.pdf"]);
  });

  it("keeps an EPUB and a PDF side by side", async () => {
    const { call, attach } = await setup();
    const book = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body as Book;
    await attach(book.id, buildPdf());
    const res = await attach(book.id, buildEpub({ title: "Dune" }));
    expect(res.body.files.map((f: BookFile) => f.path)).toEqual([
      "Unknown author/Dune.epub",
      "Unknown author/Dune.pdf",
    ]);
  });
});

describe("the folder follows the catalogue", () => {
  it("moves files and writes the new title when the book is renamed", async () => {
    const { addFile, call, onDisk } = await setup();
    const added = await addFile(buildEpub({ title: "Rose" }), {
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
    });
    const old = added.body.files[0].path;

    const renamed = await call(`/books/${added.body.id}`, "PATCH", {
      title: "Der Name der Rose",
    });
    const path = renamed.body.files[0].path;
    expect(path).toBe("Eco, Umberto/Der Name der Rose.epub");
    expect(existsSync(onDisk(old))).toBe(false);
    expect(readEpub(readFileSync(onDisk(path))).title).toBe(
      "Der Name der Rose",
    );
    expect(renamed.body.files[0].size).toBe(readFileSync(onDisk(path)).length);

    const resorted = await call(`/books/${added.body.id}`, "PATCH", {
      sortAs: "Eco, U.",
    });
    expect(resorted.body.files[0].path).toBe("Eco, U/Der Name der Rose.epub");
    // The old author folder went with its last file.
    expect(existsSync(onDisk("Eco, Umberto"))).toBe(false);
  });

  it("writes a corrected author into the EPUB", async () => {
    const { addFile, call, onDisk } = await setup();
    const added = await addFile(buildEpub({ title: "Momo" }), {
      title: "Momo",
      authors: ["Michael End"],
    });

    const corrected = await call(`/books/${added.body.id}`, "PATCH", {
      authors: ["Michael Ende"],
    });

    const [file] = corrected.body.files;
    expect(readEpub(readFileSync(onDisk(file.path))).authors).toEqual([
      "Michael Ende",
    ]);
  });

  it("writes a new title into an EPUB that cannot be moved", async () => {
    const { app, addFile, call, onDisk } = await setup();
    const added = await addFile(buildEpub({ title: "Rose" }), {
      title: "Rose",
    });
    app.db.$client.exec(
      "CREATE TRIGGER broken BEFORE UPDATE OF path ON book_file BEGIN SELECT RAISE(ABORT, 'broken'); END",
    );

    const renamed = await call(`/books/${added.body.id}`, "PATCH", {
      title: "Der Name der Rose",
    });

    expect(renamed.status).toBe(200);
    const [file] = renamed.body.files;
    expect(file.path).toBe(added.body.files[0].path);
    expect(readEpub(readFileSync(onDisk(file.path))).title).toBe(
      "Der Name der Rose",
    );
  });

  it("fails when a new title cannot be written into the EPUB", async () => {
    const { app, addFile, call } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const added = await addFile(buildEpub({ title: "Rose" }), {
      title: "Rose",
    });
    app.db.$client.exec(
      "CREATE TRIGGER broken BEFORE UPDATE OF sha256 ON book_file BEGIN SELECT RAISE(ABORT, 'broken'); END",
    );

    const renamed = await call(`/books/${added.body.id}`, "PATCH", {
      title: "Der Name der Rose",
    });

    expect(renamed.status).toBe(500);
  });

  it("numbers a name that is taken, ignoring case", async () => {
    const { addFile } = await setup();
    const first = await addFile(buildPdf("1"), {
      title: "Poems",
      authors: ["Anon Ymous"],
    });
    const second = await addFile(buildPdf("2"), {
      title: "poems",
      authors: ["Anon Ymous"],
    });
    expect(first.body.files[0].path).toBe("Ymous, Anon/Poems.pdf");
    expect(second.body.files[0].path).toBe("Ymous, Anon/poems (2).pdf");
  });

  it("writes a new cover into the EPUB", async () => {
    const { addFile, putCover, onDisk } = await setup();
    const added = await addFile(buildEpub({ title: "Momo" }), {
      title: "Momo",
    });
    await putCover(added.body.id, "#123456");
    const cover = readEpub(
      readFileSync(onDisk(added.body.files[0].path)),
    ).cover;
    expect(cover?.subarray(0, 2)).toEqual(new Uint8Array([0xff, 0xd8]));
  });
});

describe("names by the pattern", () => {
  const seriesLayout = patternLayouts.find(({ id }) => id === "series")
    ?.patterns as FilePatterns;
  const messiah = {
    title: "Dune Messiah",
    authors: ["Frank Herbert"],
    seriesName: "Dune",
    seriesPosition: 2,
  };

  it("names an e-book after the series layout", async () => {
    const { app, addFile, call, onDisk } = await setup();
    storeFilePatterns(app.db, seriesLayout);
    const added = await addFile(buildEpub({ title: "Dune Messiah" }), messiah);
    expect(added.body.files[0].path).toBe(
      "Herbert, Frank/Dune/02 - Dune Messiah.epub",
    );

    const alone = await call(`/books/${added.body.id}`, "PATCH", {
      seriesId: null,
    });

    expect(alone.body.files[0].path).toBe("Herbert, Frank/Dune Messiah.epub");
    expect(existsSync(onDisk(alone.body.files[0].path))).toBe(true);
    expect(existsSync(onDisk("Herbert, Frank/Dune"))).toBe(false);
  });

  it("moves an e-book when anything in its name changes", async () => {
    const { app, addFile, call, onDisk } = await setup();
    storeFilePatterns(app.db, {
      ...defaultPatterns,
      ebook: "{language}/{year}/{author}/{series} {number} {title}",
    });
    const added = await addFile(buildEpub({ title: "Dune Messiah" }), {
      ...messiah,
      language: "en",
      publishedYear: 1969,
    });
    const path = async (change: Record<string, unknown>) => {
      const res = await call(`/books/${added.body.id}`, "PATCH", change);
      const [file] = res.body.files;
      expect(existsSync(onDisk(file.path))).toBe(true);
      return file.path;
    };

    expect(await path({ seriesPosition: 1.5 })).toBe(
      "en/1969/Frank Herbert/Dune 01.5 Dune Messiah.epub",
    );
    expect(await path({ seriesName: "Arrakis" })).toBe(
      "en/1969/Frank Herbert/Arrakis 01.5 Dune Messiah.epub",
    );
    expect(await path({ language: "de", publishedYear: 1970 })).toBe(
      "de/1970/Frank Herbert/Arrakis 01.5 Dune Messiah.epub",
    );
    expect(await path({ authors: ["F. Herbert"] })).toBe(
      "de/1970/F. Herbert/Arrakis 01.5 Dune Messiah.epub",
    );
    expect(readdirSync(app.ebookDir)).toEqual(["de"]);
  });

  it("stores an e-book at the top of the folder", async () => {
    const { app, addFile, call } = await setup();
    storeFilePatterns(app.db, {
      ...defaultPatterns,
      ebook: "{author_sort} - {title}",
    });
    const added = await addFile(buildPdf(), messiah);
    const [file] = added.body.files;
    expect(file.path).toBe("Herbert, Frank - Dune Messiah.pdf");

    await call(`/files/${file.id}`, "DELETE");

    expect(readdirSync(app.ebookDir)).toEqual([]);
  });

  it("keeps the books of a series named like a system's folder", async () => {
    const { app, addFile, call, onDisk } = await setup();
    storeFilePatterns(app.db, {
      ...defaultPatterns,
      ebook: "{author_sort}/{series}/{title}",
    });
    const author = { authors: ["Frank Herbert"] };
    const kept = await addFile(buildPdf("1"), {
      ...author,
      title: "Kept",
      seriesName: "@eaDir",
    });
    const other = await addFile(buildPdf("2"), { ...author, title: "Other" });

    await call(`/files/${other.body.files[0].id}`, "DELETE");

    expect(existsSync(onDisk(kept.body.files[0].path))).toBe(true);
  });

  it("removes folders that hold only system files", async () => {
    const { addFile, call, onDisk } = await setup();
    const move = async (author: string, extra: string) => {
      const added = await addFile(buildPdf(author), {
        title: "Dune",
        authors: [author],
      });
      writeFileSync(onDisk(`${author}/${extra}`), "bytes");
      await call(`/books/${added.body.id}`, "PATCH", { sortAs: "Moved" });
    };

    await move("Homer", ".DS_Store");
    await move("Sappho", "notes.txt");

    expect(existsSync(onDisk("Homer"))).toBe(false);
    expect(readdirSync(onDisk("Sappho"))).toEqual(["notes.txt"]);
  });
});

describe("an author's folder that empties as another e-book goes into it", () => {
  function holdNext(operation: "copyFile" | "rename") {
    const reached = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    holds.set(operation, () => {
      reached.resolve();
      return released.promise;
    });
    return { reached: reached.promise, release: () => released.resolve() };
  }

  /**
   * Removes `file` while `change` has made its folder and not yet put its
   * e-book there, which is where `operation` is held.
   */
  async function removeDuring(
    t: Awaited<ReturnType<typeof setup>>,
    file: BookFile,
    operation: "copyFile" | "rename",
    change: () => ReturnType<Awaited<ReturnType<typeof setup>>["call"]>,
  ) {
    const held = holdNext(operation);
    const changing = change();
    await held.reached;
    const removing = t.call(`/files/${file.id}`, "DELETE");
    // The removal may wait for the change, so it cannot just be awaited.
    await Promise.race([removing, setTimeout(500)]);
    held.release();
    expect((await removing).status).toBe(200);
    return changing;
  }

  const addHomer = async (t: Awaited<ReturnType<typeof setup>>) => {
    const res = await t.addFile(buildPdf("1"), {
      title: "Iliad",
      authors: ["Homer"],
    });
    return res.body.files[0] as BookFile;
  };

  it("keeps the folder of an e-book that is being stored", async () => {
    const t = await setup();
    const iliad = await addHomer(t);
    const { id: upload } = (await t.stage(buildPdf("2"))).body;

    const added = await removeDuring(t, iliad, "copyFile", () =>
      t.call("/books", "POST", {
        title: "Odyssey",
        authors: ["Homer"],
        upload,
      }),
    );

    expect(added.status).toBe(201);
    expect(readdirSync(t.onDisk("Homer"))).toEqual(["Odyssey.pdf"]);
  });

  it("keeps the folder of an e-book that is being moved there", async () => {
    const t = await setup();
    const iliad = await addHomer(t);
    const other = await t.addFile(buildPdf("2"), {
      title: "Odyssey",
      authors: ["Sappho"],
    });

    const renamed = await removeDuring(t, iliad, "rename", () =>
      t.call(`/books/${other.body.id}`, "PATCH", { authors: ["Homer"] }),
    );

    expect(renamed.status).toBe(200);
    expect(readdirSync(t.onDisk("Homer"))).toEqual(["Odyssey.pdf"]);
  });
});

describe("temporary files", () => {
  const addMomo = async () => {
    const t = await setup();
    const added = await t.addFile(buildEpub({ title: "Momo" }), {
      title: "Momo",
    });
    const [file] = added.body.files;
    return { ...t, id: added.body.id as string, path: t.onDisk(file.path) };
  };

  it("leaves none beside an EPUB that cannot be rewritten", async () => {
    const t = await addMomo();
    writeFileSync(t.path, "damaged");

    await t.call(`/books/${t.id}`, "PATCH", { authors: ["Michael Ende"] });
    await t.putCover(t.id);

    expect(readdirSync(t.app.ebookDir, { recursive: true }).sort()).toEqual([
      "Ende, Michael",
      "Ende, Michael/Momo.epub",
    ]);
  });

  it("leaves none when a rewrite fails before the swap", async () => {
    const t = await addMomo();
    const insert = t.app.db.insert.bind(t.app.db);
    // The record of the change, which is the last step before the swap.
    vi.spyOn(t.app.db, "insert").mockImplementation((table) => {
      if (table === meta) throw new Error("disk full");
      return insert(table);
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await t.putCover(t.id)).status).toBe(500);

    expect(readdirSync(t.onDisk("Unknown author"))).toEqual(["Momo.epub"]);
  });

  it("leaves none when a new file cannot be recorded", async () => {
    const t = await setup();
    const { id: upload } = (await t.stage(buildPdf())).body;
    const insert = t.app.db.insert.bind(t.app.db);
    vi.spyOn(t.app.db, "insert").mockImplementation((table) => {
      if (table === meta) throw new Error("disk full");
      return insert(table);
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const added = await t.call("/books", "POST", { title: "Dune", upload });

    expect(added.status).toBe(500);
    expect(readdirSync(t.app.ebookDir)).toEqual([]);
  });
});

describe("downloading and removing", () => {
  it("downloads the file with its name", async () => {
    const { addFile, get } = await setup();
    const added = await addFile(buildEpub({ title: "Jugend" }), {
      title: "Jugend ohne Gott",
      authors: ["Ödön von Horváth"],
    });
    const file = added.body.files[0];
    expect(file.url).toBe(`/api/v1/files/${file.id}`);
    const res = await get(file.url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/epub+zip");
    expect(res.headers.get("content-disposition")).toBe(
      `attachment; filename="Jugend ohne Gott.epub"; filename*=UTF-8''Jugend%20ohne%20Gott.epub`,
    );
    expect((await res.arrayBuffer()).byteLength).toBe(file.size);
  });

  it("downloads only for signed-in users", async () => {
    const { addFile, get } = await setup();
    const added = await addFile(buildPdf(), { title: "Secret" });
    const res = await get(added.body.files[0].url, false);
    expect(res.status).toBe(401);
  });

  it("removes a file from disk and keeps the book while a copy remains", async () => {
    const { call, onDisk, attach } = await setup();
    const book = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body as Book;
    const added = await attach(book.id, buildPdf());
    const file = added.body.files[0];
    const res = await call(`/files/${file.id}`, "DELETE");
    expect(res.body).toEqual({
      removed: true,
      bookKept: true,
      bookInLibrary: true,
    });
    expect(existsSync(onDisk(file.path))).toBe(false);
    expect((await call(`/books/${book.id}`)).body.files).toEqual([]);
  });

  it("deletes the book with its last file when nothing else refers to it", async () => {
    const { addFile, call } = await setup();
    const added = await addFile(buildPdf(), { title: "Gone" });
    const res = await call(`/files/${added.body.files[0].id}`, "DELETE");
    expect(res.body).toEqual({
      removed: true,
      bookKept: false,
      bookInLibrary: false,
    });
    expect((await call(`/books/${added.body.id}`)).status).toBe(404);
  });

  it("shows a file deleted outside the app as missing and lets it be removed", async () => {
    const { addFile, call, onDisk } = await setup();
    const added = await addFile(buildEpub({ title: "Lost" }), {
      title: "Lost",
    });
    const file = added.body.files[0];
    rmSync(onDisk(file.path));

    const book = (await call(`/books/${added.body.id}`)).body;
    expect(book.files).toMatchObject([{ id: file.id, missing: true }]);
    // A rename leaves a missing file where the catalogue had it.
    const renamed = await call(`/books/${added.body.id}`, "PATCH", {
      title: "Found",
    });
    expect(renamed.body.files[0].path).toBe(file.path);

    const res = await call(`/files/${file.id}`, "DELETE");
    expect(res.body).toEqual({
      removed: true,
      bookKept: false,
      bookInLibrary: false,
    });
  });
});

describe("borrowing from the add dialog", () => {
  it("starts the loan on the day the client sends", async () => {
    const { call } = await setup();
    await call("/books", "POST", {
      title: "Lent to us",
      borrowedFrom: { name: "Lena" },
      borrowedOn: "2026-11-13",
    });
    const loans = (await call("/loans/borrowed")).body.items;
    expect(loans).toMatchObject([{ startedOn: "2026-11-13" }]);
  });
});

describe("replacing a file", () => {
  it("preserves the old file and skips cover save when replacing fails", async () => {
    const { app, addFile, onDisk } = await setup();
    const { storeEbook } = await import("./store.ts");
    const first = await addFile(buildEpub({ title: "Keep Me" }), {
      title: "Keep Me",
    });
    const bookId = first.body.id as string;
    const oldPath = first.body.files[0].path as string;
    const oldBytes = readFileSync(onDisk(oldPath));

    await expect(
      storeEbook(
        app.db,
        app.paths,
        app.clock,
        "missing-user",
        bookId,
        {
          format: "epub",
          path: join(app.paths.uploadsDir, "does-not-exist.epub"),
          size: 100,
          sha256: "deadbeef",
          epub: {
            title: "Broken",
            authors: [],
            language: null,
            isbns: [],
            description: null,
            publishedYear: null,
            categories: [],
            series: null,
            cover: await image("png"),
            isProtected: false,
            characters: null,
            printedIsbns: [],
          },
        },
        true,
      ),
    ).rejects.toThrow();

    expect(existsSync(onDisk(oldPath))).toBe(true);
    expect(readFileSync(onDisk(oldPath))).toEqual(oldBytes);
    const stored = app.db
      .select({ coverPath: book.coverPath })
      .from(book)
      .where(eq(book.id, bookId))
      .get();
    expect(stored?.coverPath).toBeNull();
  });

  it("keeps the new file from a removal confirmed for the old one", async () => {
    const { call, attach, onDisk } = await setup();
    const { id } = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body as Book;
    const seen = (await attach(id, buildPdf("first"))).body;
    const [file] = (await attach(id, buildPdf("second"), true)).body.files;
    const remove = (copies: { id: string }[], files: BookFile[]) =>
      call("/books/remove", "POST", {
        bookIds: [id],
        only: { copyIds: copies.map((copy) => copy.id), files },
      });

    expect((await remove(seen.copies, seen.files)).body).toEqual({
      removed: 0,
      kept: [id],
      inLibrary: [id],
    });
    expect((await call(`/books/${id}`)).body).toMatchObject({
      copies: [],
      files: [file],
    });
    expect(readFileSync(onDisk(file.path), "latin1")).toContain("second");

    expect((await remove([], [file])).body.removed).toBe(1);
    expect(existsSync(onDisk(file.path))).toBe(false);
  });

  it("leaves another's file that has the name of a missing one by now", async () => {
    const { app, addFile, attach, call, onDisk } = await setup();
    const add = async (title: string) =>
      (await addFile(buildPdf(title), { title })).body as Book;
    const first = await add("First");
    await add("Second one");
    const path = "Unknown author/First.pdf";
    // As after restoring only the database, from before the books were renamed.
    renameSync(onDisk("Unknown author/Second one.pdf"), onDisk(path));

    const replaced = await attach(first.id, buildPdf("a new version"), true);
    expect(replaced.body.files[0].path).toBe("Unknown author/First (2).pdf");
    expect(readFileSync(onDisk(path), "latin1")).toContain("Second one");

    app.db
      .update(bookFile)
      .set({ path })
      .where(eq(bookFile.bookId, first.id))
      .run();
    await call(`/files/${first.files[0]?.id}`, "DELETE");
    expect(readFileSync(onDisk(path), "latin1")).toContain("Second one");
  });

  it("writes no title into another's file that has its name by now", async () => {
    const { addFile, call, onDisk } = await setup();
    const add = async (title: string) =>
      (await addFile(buildEpub({ title }), { title })).body as Book;
    const first = await add("First");
    await add("Second one");
    renameSync(
      onDisk("Unknown author/Second one.epub"),
      onDisk("Unknown author/First.epub"),
    );

    const renamed = await call(`/books/${first.id}`, "PATCH", {
      title: "New title",
    });
    const [file] = renamed.body.files;
    expect(readEpub(readFileSync(onDisk(file.path))).title).toBe("Second one");
  });

  it("deletes a file only while it is the one the person saw", async () => {
    const { call, addFile, attach, onDisk } = await setup();
    const { id, files } = (await addFile(buildPdf("first"), { title: "Dune" }))
      .body as Book;
    const [seen] = files;
    const [file] = (await attach(id, buildPdf("second"), true)).body.files;
    const remove = ({ id, createdAt }: BookFile) =>
      call(`/files/${id}?createdAt=${createdAt}`, "DELETE");

    expect((await remove(seen as BookFile)).body).toEqual({
      removed: false,
      bookKept: true,
      bookInLibrary: true,
    });
    expect((await call(`/books/${id}`)).body.files).toEqual([file]);
    expect(readFileSync(onDisk(file.path), "latin1")).toContain("second");

    expect((await remove(file)).body).toEqual({
      removed: true,
      bookKept: false,
      bookInLibrary: false,
    });
    expect(existsSync(onDisk(file.path))).toBe(false);
  });

  it("removes a missing file only while it is not on the disk", async () => {
    const { call, addFile, onDisk } = await setup();
    const { id, files } = (await addFile(buildPdf("first"), { title: "Dune" }))
      .body as Book;
    const [file] = files as [BookFile];
    const remove = () =>
      call(
        `/files/${file.id}?createdAt=${file.createdAt}&missing=true`,
        "DELETE",
      );

    expect(await remove()).toEqual({
      status: 200,
      body: { removed: false, bookKept: true, bookInLibrary: true },
    });
    expect((await call(`/books/${id}`)).body.files).toEqual([file]);
    expect(existsSync(onDisk(file.path))).toBe(true);

    rmSync(onDisk(file.path));
    expect((await remove()).body).toEqual({
      removed: true,
      bookKept: false,
      bookInLibrary: false,
    });
  });

  it("keeps the entry of a missing file while the e-book folder is away", async () => {
    const { app, call, addFile } = await setup();
    const add = async (title: string) =>
      (await addFile(buildPdf(title), { title })).body as Book;
    const dune = await add("Dune");
    const emma = await add("Emma");
    const remove = ({ files }: Book) =>
      call(
        `/files/${files[0]?.id}?createdAt=${files[0]?.createdAt}&missing=true`,
        "DELETE",
      );
    const away = {
      status: 503,
      body: { error: expect.objectContaining({ code: "folder_unavailable" }) },
    };

    renameSync(app.ebookDir, `${app.ebookDir}.away`);
    expect(await remove(dune)).toEqual(away);
    // As the place where a network disk is mounted, with what we put there.
    mkdirSync(join(app.ebookDir, "_import"), { recursive: true });
    writeFileSync(join(app.ebookDir, ".DS_Store"), "");
    expect(await remove(dune)).toEqual(away);
    const { body } = await call(`/books/${dune.id}`);
    expect(body.files).toMatchObject([{ id: dune.files[0]?.id }]);

    expect((await call(`/files/${emma.files[0]?.id}`, "DELETE")).status).toBe(
      200,
    );
    expect((await remove(dune)).body).toMatchObject({ removed: true });
  });

  it("keeps the new file from a removal that waits until it is stored", async () => {
    const { app, addFile, onDisk } = await setup();
    const { id, files } = (await addFile(buildPdf("first"), { title: "Dune" }))
      .body;
    const path = join(app.paths.uploadsDir, "second.pdf");
    writeFileSync(path, buildPdf("second"));
    const staged = await readEbookFile(path);
    const userId = app.db.select().from(user).get()?.id ?? "";

    const { db, paths, clock } = app;
    const storing = storeEbook(db, paths, clock, userId, id, staged, true);
    const removing = removeBooks(db, paths, clock, [id], {
      copyIds: [],
      files,
    });
    await storing;
    expect(await removing).toEqual({ removed: 0, kept: [id], inLibrary: [id] });
    expect(readFileSync(onDisk(files[0].path), "latin1")).toContain("second");
  });
});

describe("changes while an EPUB waits to be written", () => {
  /** Keeps every EPUB waiting, as a large one at work does, until released. */
  function holdLine() {
    const { promise, resolve } = Promise.withResolvers<void>();
    void inTurn("epub", () => promise);
    // A test that fails would else block every later one.
    onTestFinished(() => resolve());
    return resolve;
  }

  /** How many EPUBs have joined the line so far, with those that keep it. */
  const joinedLine = () =>
    vi.mocked(inTurn).mock.calls.filter(([key]) => key === "epub").length;

  /** Starts adding `epub` as a book and waits until its file is in the line. */
  async function startAdding(
    epub: Uint8Array,
    title: string,
    app = createTestApp(),
  ) {
    const t = await setup(app);
    const { id: upload } = (await t.stage(epub)).body;
    const books = () => t.app.db.select().from(book).all();
    const release = holdLine();
    const joined = joinedLine();
    const adding = t.call("/books", "POST", { title, upload });
    await vi.waitFor(() => expect(joinedLine()).toBe(joined + 1));
    const id = books()[0]?.id ?? "";
    return { ...t, upload, books, release, adding, id };
  }

  /** The e-book folder's files, and no trace of a change. */
  function stored({ app }: Awaited<ReturnType<typeof setup>>) {
    expect(pendingEntries(app.db)).toEqual([]);
    return readdirSync(app.ebookDir, { recursive: true }).sort();
  }

  it("gives the file the title the book got meanwhile", async () => {
    const t = await startAdding(buildEpub({ title: "Old" }), "Old");
    const renaming = t.call(`/books/${t.id}`, "PATCH", { title: "New" });
    await vi.waitFor(() => expect(t.books()[0]?.title).toBe("New"));
    t.release();
    expect((await t.adding).status).toBe(201);
    expect((await renaming).status).toBe(200);

    expect(stored(t)).toEqual(["Unknown author", "Unknown author/New.epub"]);
    const bytes = readFileSync(t.onDisk("Unknown author/New.epub"));
    expect(readEpub(bytes).title).toBe("New");
  });

  it("takes a folder that an audiobook left meanwhile", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "hootshelf-test-"));
    const app = createTestApp(
      { AUDIOBOOK_DIR: join(dataDir, "ebook") },
      { dataDir },
    );
    storeFilePatterns(app.db, {
      ...defaultPatterns,
      ebook: "{author_sort}/{title}/{title}",
    });
    const leave = holdName(app.audiobookDir, "Unknown author/Momo");
    const t = await startAdding(buildEpub(), "Momo", app);
    await vi.waitFor(() =>
      expect(readdirSync(t.onDisk("Unknown author"))).toEqual(["Momo (2)"]),
    );
    leave();
    t.release();
    expect((await t.adding).status).toBe(201);

    const folder = "Unknown author";
    expect(readdirSync(t.onDisk(folder), { recursive: true })).toEqual([
      "Momo",
      "Momo/Momo.epub",
    ]);
  });

  it("keeps the cover the book got meanwhile", async () => {
    const own = { data: await image("png"), type: "image/png" as const };
    const t = await startAdding(buildEpub({ cover: own }), "Momo");
    const picturing = t.putCover(t.id, "#123456");
    await vi.waitFor(() => expect(t.books()[0]?.coverPath).toBeTruthy());
    const { coverPath } = t.books()[0] as { coverPath: string };
    t.release();
    expect((await t.adding).status).toBe(201);
    await picturing;

    expect(t.books()[0]?.coverPath).toBe(coverPath);
    const bytes = readFileSync(t.onDisk("Unknown author/Momo.epub"));
    const full = readFileSync(join(t.app.paths.coversDir, coverPath));
    expect(Buffer.from(readEpub(bytes).cover ?? [])).toEqual(full);
  });

  it("leaves nothing behind when the book is removed meanwhile", async () => {
    const t = await startAdding(buildEpub({ title: "Gone" }), "Gone");
    await t.call("/books/remove", "POST", { bookIds: [t.id] });
    expect(t.books()).toEqual([]);
    t.release();
    expect((await t.adding).status).toBe(409);
    expect(stored(t)).toEqual([]);
  });

  it("refuses an upload that is discarded meanwhile", async () => {
    const t = await startAdding(buildEpub({ title: "Never mind" }), "Mind");
    await t.app.request(`/api/v1/uploads/${t.upload}`, {
      method: "DELETE",
      token: t.token,
    });
    t.release();
    const { status, body } = await t.adding;
    expect([status, body.error.code]).toEqual([404, "not_found"]);
    expect(t.books()).toEqual([]);
    expect(stored(t)).toEqual([]);
  });

  it("puts an upload that is sent twice into one book", async () => {
    const t = await startAdding(buildEpub({ title: "Twice" }), "Twice");
    const releaseSecond = holdLine();
    const again = t.call("/books", "POST", {
      title: "Twice",
      upload: t.upload,
    });
    await vi.waitFor(() => expect(t.books()).toHaveLength(2));
    t.release();
    const added = await t.adding;
    expect(added.status).toBe(201);
    releaseSecond();
    const { status, body } = await again;
    expect([status, body.error]).toMatchObject([
      409,
      { code: "duplicate_file", bookId: added.body.id },
    ]);
    expect(t.books()).toHaveLength(1);
    expect(stored(t)).toEqual(["Unknown author", "Unknown author/Twice.epub"]);
  });

  it("gives books of the same name a file each", async () => {
    const t = await setup();
    const uploads: string[] = [];
    for (const description of ["One", "Two", "Three", "Four"]) {
      const staged = await t.stage(buildEpub({ description }));
      uploads.push(staged.body.id);
    }
    const release = holdLine();
    const adding = uploads.map((upload) =>
      t.call("/books", "POST", { title: "Same", upload }),
    );
    await vi.waitFor(() =>
      expect(t.app.db.select().from(book).all()).toHaveLength(4),
    );
    release();
    const files = (await Promise.all(adding)).map((res) => res.body.files[0]);
    expect(files.map((file) => file.path).sort()).toEqual([
      "Unknown author/Same (2).epub",
      "Unknown author/Same (3).epub",
      "Unknown author/Same (4).epub",
      "Unknown author/Same.epub",
    ]);
    expect(files.some((file) => file.missing)).toBe(false);
  });

  it("deletes a file once it has been rewritten", async () => {
    const t = await setup();
    const added = await t.addFile(buildEpub({ title: "Old" }), {
      title: "Old",
    });
    const [file] = added.body.files;
    const release = holdLine();
    const renaming = t.call(`/books/${added.body.id}`, "PATCH", {
      title: "New",
    });
    await vi.waitFor(() =>
      expect(existsSync(t.onDisk("Unknown author/New.epub"))).toBe(true),
    );
    const deleting = t.call(`/files/${file.id}`, "DELETE");
    release();
    await renaming;
    expect((await deleting).body).toEqual({
      removed: true,
      bookKept: false,
      bookInLibrary: false,
    });
    expect(stored(t)).toEqual([]);
  });
});

describe("recovering at startup", () => {
  const sha256Of = (path: string) =>
    createHash("sha256").update(readFileSync(path)).digest("hex");

  /** Runs the startup step and checks every e-book row against its file. */
  async function recover(app: ReturnType<typeof createTestApp>) {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);
    expect(pendingEntries(app.db)).toEqual([]);
    for (const row of app.db.select().from(bookFile).all()) {
      expect(sha256Of(join(app.ebookDir, row.path))).toBe(row.sha256);
    }
  }

  it("brings back an e-book whose replacement stopped before the commit", async () => {
    const { app, call, attach, onDisk } = await setup();
    const added = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body as Book;
    const first = await attach(added.id, buildPdf("first"));
    const path = first.body.files[0].path as string;
    const before = readFileSync(onDisk(path));

    const stop = stopBeforeCommit(app.db, [app.ebookDir]);
    const replaced = await attach(added.id, buildPdf("second"), true);
    expect(replaced.status).toBe(500);
    stop.restore();
    // As the stop left it: the new file in place, the old one aside.
    expect(readFileSync(onDisk(path), "latin1")).toContain("second");
    expect(readdirSync(onDisk("Unknown author"))).toHaveLength(2);

    await recover(app);
    expect(readFileSync(onDisk(path))).toEqual(before);
    expect(readdirSync(onDisk("Unknown author"))).toEqual(["Dune.pdf"]);
  });

  const aside = ".replaced-22222222-2222-4222-8222-222222222222.tmp";

  /** A book with a PDF whose first replacement is still to come. */
  async function withPdf(
    title = "Dune",
    t?: Awaited<ReturnType<typeof setup>>,
  ) {
    const { app, token, call, attach, onDisk, ...rest } = t ?? (await setup());
    const { id } = (await call("/books", "POST", { title, copy: {} }))
      .body as Book;
    const { files } = (await attach(id, buildPdf(`first ${title}`))).body;
    const file = files[0] as BookFile;
    return { app, token, call, attach, onDisk, ...rest, id, file };
  }

  /** The same after a replacement that the disk interrupted for good: the old file is still aside. */
  async function withFailedReplacement(pattern = defaultPatterns.ebook) {
    const t = await withPdf();
    vi.spyOn(console, "error").mockImplementation(() => {});
    storeFilePatterns(t.app.db, { ...defaultPatterns, ebook: pattern });
    const upload = await t.app.upload(t.token, [
      { name: "book.pdf", bytes: buildPdf("second") },
    ]);
    const fail = async () => {
      holds.set("rename", fail);
      throw new Error("No disk");
    };
    holds.set("rename", async () => {
      holds.set("rename", fail);
    });
    const failed = await t.call(`/books/${t.id}/files`, "POST", {
      upload,
      replace: true,
    });
    expect(failed.status).toBe(500);
    expect(existsSync(t.onDisk(t.file.path))).toBe(false);
    expect(pendingEntries(t.app.db)).toHaveLength(1);
    return { ...t, upload, mount: () => holds.delete("rename") };
  }

  it.each([defaultPatterns.ebook, "{title}/{title}"])(
    "keeps an e-book that was replaced after a replacement that failed, under %s",
    async (pattern) => {
      const t = await withFailedReplacement(pattern);
      const again = () =>
        t.call(`/books/${t.id}/files`, "POST", {
          upload: t.upload,
          replace: true,
        });
      expect((await again()).status).toBe(500);
      expect(pendingEntries(t.app.db)).toHaveLength(1);

      t.mount();
      expect((await again()).status).toBe(201);
      await recover(t.app);
      const [row] = t.app.db.select().from(bookFile).all();
      expect(readFileSync(t.onDisk(row?.path ?? ""), "latin1")).toContain(
        "second",
      );
      expect(
        readdirSync(t.app.ebookDir, { recursive: true }).filter((name) =>
          /\.(pdf|tmp)$/.test(String(name)),
        ),
      ).toEqual([row?.path]);
    },
  );

  it("moves an e-book although its replacement before that failed", async () => {
    const t = await withFailedReplacement();
    t.mount();
    await t.call(`/books/${t.id}`, "PATCH", { title: "Renamed" });
    expect(readdirSync(t.onDisk("Unknown author"))).toEqual(["Renamed.pdf"]);
    await recover(t.app);
  });

  it("removes an e-book for good although its replacement before that failed", async () => {
    const t = await withFailedReplacement();
    t.mount();
    const removed = await t.call(`/files/${t.file.id}`, "DELETE");
    expect(removed.status).toBe(200);
    await recover(t.app);
    expect(readdirSync(t.app.ebookDir)).toEqual([]);
  });

  it.each(["with", "without"])(
    "brings back an e-book when its folder is mounted again, %s the new file in place",
    async (state) => {
      const { app, id, attach, file, onDisk } = await withPdf();
      const stop = stopBeforeCommit(app.db, [app.ebookDir]);
      await attach(id, buildPdf("second"), true);
      stop.restore();
      if (state === "without") rmSync(onDisk(file.path));

      const away = `${app.ebookDir}.away`;
      renameSync(app.ebookDir, away);
      mkdirSync(app.ebookDir);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await recoverReplacements(app.db, app.paths);
      expect.soft(pendingEntries(app.db)).toHaveLength(1);
      expect.soft(warn).toHaveBeenCalledOnce();
      rmSync(app.ebookDir, { recursive: true });
      renameSync(away, app.ebookDir);

      await recover(app);
      expect(readdirSync(onDisk("Unknown author"))).toEqual(["Dune.pdf"]);
    },
  );

  it("keeps an aside whose entry is lost while a file beside it is missing", async () => {
    const { app, file, onDisk } = await withPdf();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    renameSync(onDisk(file.path), onDisk(`Unknown author/${aside}`));
    mkdirSync(onDisk("Eco, Umberto"));
    writeFileSync(onDisk(`Eco, Umberto/${aside}`), "replaced");

    await recoverReplacements(app.db, app.paths);
    expect(readdirSync(onDisk("Unknown author"))).toEqual([aside]);
    expect(existsSync(onDisk("Eco, Umberto"))).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain(aside);

    cpSync(onDisk(`Unknown author/${aside}`), onDisk(file.path));
    await recover(app);
    expect(readdirSync(onDisk("Unknown author"))).toEqual(["Dune.pdf"]);
  });

  describe("after a change that was left over", () => {
    /** Two stored e-books; the entry is for the first one. */
    async function withTwo() {
      const t = await withPdf("Dune");
      const { file: other } = await withPdf("Emma", t);
      return { ...t, other };
    }

    it.each(["Dune.pdf", "DUNE.pdf"])(
      "leaves alone what was stored since where a new one went, as %s",
      async (name) => {
        const { app } = await withPdf();
        recordPending(app.db, {
          root: "ebook",
          fileId: null,
          target: `Unknown author/${name}`,
          aside: null,
        });
        await recover(app);
      },
    );

    it("leaves alone what was stored since where one was moved", async () => {
      const { app, file, other } = await withTwo();
      recordPending(app.db, {
        root: "ebook",
        fileId: file.id,
        target: null,
        aside: { path: other.path, from: file.path },
      });
      await recover(app);
    });

    it("leaves alone the e-book itself when it was stored since", async () => {
      const { app, file, other } = await withTwo();
      recordPending(app.db, {
        root: "ebook",
        fileId: file.id,
        target: file.path,
        aside: { path: `Unknown author/${aside}`, from: other.path },
      });
      await recover(app);
    });

    it("puts no file back where a missing one of another book belongs", async () => {
      const { app, file, other, onDisk } = await withTwo();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      rmSync(onDisk(other.path));
      writeFileSync(onDisk(`Unknown author/${aside}`), "the only copy");
      recordPending(app.db, {
        root: "ebook",
        fileId: file.id,
        target: null,
        aside: {
          path: `Unknown author/${aside}`,
          from: other.path.toUpperCase(),
        },
      });
      await recoverReplacements(app.db, app.paths);
      expect(readdirSync(onDisk("Unknown author")).sort()).toEqual([
        aside,
        "Dune.pdf",
      ]);
      expect(pendingEntries(app.db)).toHaveLength(1);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining(onDisk(`Unknown author/${aside}`)),
      );
    });

    it("puts no file back over one that has its name now", async () => {
      const { app, file, other, onDisk } = await withTwo();
      vi.spyOn(console, "warn").mockImplementation(() => {});
      writeFileSync(onDisk(`Unknown author/${aside}`), "the only copy");
      recordPending(app.db, {
        root: "ebook",
        fileId: file.id,
        target: null,
        aside: { path: `Unknown author/${aside}`, from: other.path },
      });
      await recoverReplacements(app.db, app.paths);
      expect(sha256Of(onDisk(other.path))).toBe(
        app.db.select().from(bookFile).where(eq(bookFile.id, other.id)).get()
          ?.sha256,
      );
      expect(readFileSync(onDisk(`Unknown author/${aside}`), "utf8")).toBe(
        "the only copy",
      );
      expect(pendingEntries(app.db)).toHaveLength(1);
    });
  });

  it("moves an e-book back whose move stopped before the commit", async () => {
    const { app, addFile, call, onDisk } = await setup();
    const added = await addFile(buildEpub({ title: "Rose" }), {
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
    });
    const path = added.body.files[0].path as string;

    const stop = stopBeforeCommit(app.db, [app.ebookDir]);
    await call(`/books/${added.body.id}`, "PATCH", { sortAs: "Eco" });
    stop.restore();
    expect(existsSync(onDisk("Eco/The Name of the Rose.epub"))).toBe(true);

    await recover(app);
    expect(existsSync(onDisk(path))).toBe(true);
    expect(readdirSync(app.ebookDir)).toEqual(["Eco, Umberto"]);
  });

  it("gives an e-book its old letters back when only they were to change", async () => {
    const { app, call, id, onDisk } = await withPdf();
    const stop = stopBeforeCommit(app.db, [app.ebookDir]);
    await call(`/books/${id}`, "PATCH", { title: "DUNE" });
    stop.restore();
    expect(readdirSync(onDisk("Unknown author"))).toEqual(["DUNE.pdf"]);

    await recover(app);
    expect(readdirSync(onDisk("Unknown author"))).toEqual(["Dune.pdf"]);
  });

  it("brings back an EPUB whose rewrite stopped before the commit", async () => {
    const { app, addFile, putCover, onDisk } = await setup();
    const added = await addFile(buildEpub({ title: "Momo" }), {
      title: "Momo",
    });
    const path = added.body.files[0].path as string;
    const before = readFileSync(onDisk(path));

    const stop = stopBeforeCommit(app.db, [app.ebookDir]);
    await putCover(added.body.id, "#123456");
    stop.restore();
    expect(readFileSync(onDisk(path))).not.toEqual(before);

    await recover(app);
    expect(readFileSync(onDisk(path))).toEqual(before);
    expect(readdirSync(onDisk("Unknown author"))).toEqual(["Momo.epub"]);
  });

  it("leaves no pending entry or aside after a replacement", async () => {
    const { app, call, attach, onDisk } = await setup();
    const added = (await call("/books", "POST", { title: "Dune", copy: {} }))
      .body as Book;
    await attach(added.id, buildPdf("first"));
    expect((await attach(added.id, buildPdf("second"), true)).status).toBe(201);
    expect(pendingEntries(app.db)).toEqual([]);
    expect(readdirSync(onDisk("Unknown author"))).toEqual(["Dune.pdf"]);
  });

  it("removes the folder that a stop after a move left empty", async () => {
    const { app, file } = await withPdf();
    mkdirSync(join(app.ebookDir, "Eco, Umberto/Rose"), { recursive: true });
    await recover(app);
    expect(readdirSync(app.ebookDir, { recursive: true }).sort()).toEqual([
      "Unknown author",
      file.path,
    ]);
  });

  it("deletes leftover asides and temporary files, and nothing else", async () => {
    const { app, onDisk } = await setup();
    const folder = onDisk("Eco, Umberto");
    mkdirSync(folder, { recursive: true });
    const gone = [
      ".11111111-1111-4111-8111-111111111111.tmp",
      ".replaced-22222222-2222-4222-8222-222222222222.tmp",
    ];
    const kept = [
      ".notes.tmp",
      "Book.tmp",
      ".replaced-by-hand.tmp",
      "11111111-1111-4111-8111-111111111111.tmp",
      "Rose.epub",
    ];
    for (const name of [...gone, ...kept]) {
      writeFileSync(join(folder, name), "bytes");
    }

    await recoverReplacements(app.db, app.paths);

    expect(readdirSync(folder).sort()).toEqual([...kept].sort());
  });

  it("deletes leftover temporary files at every depth", async () => {
    const { app, onDisk } = await setup();
    const inAudio = (path: string) => join(app.audiobookDir, path);
    const deep = onDisk("a/b/c");
    const audioDeep = inAudio("a/b/c/d");
    const outside = join(app.paths.dataDir, "outside");
    for (const dir of [deep, audioDeep, outside]) {
      mkdirSync(dir, { recursive: true });
    }
    const temporary = ".11111111-1111-4111-8111-111111111111.tmp";
    const gone = [
      ...[app.ebookDir, deep].flatMap((dir) => [
        join(dir, temporary),
        join(dir, ".replaced-22222222-2222-4222-8222-222222222222.tmp"),
      ]),
      join(audioDeep, ".moving-33333333-3333-4333-8333-333333333333"),
    ];
    const kept = [
      onDisk(".other.tmp"),
      join(deep, ".other.tmp"),
      join(outside, temporary),
    ];
    for (const path of [...gone, ...kept]) writeFileSync(path, "bytes");
    symlinkSync(outside, onDisk("a/link"));

    await recoverReplacements(app.db, app.paths);

    expect(gone.filter((path) => existsSync(path))).toEqual([]);
    expect(kept.filter((path) => !existsSync(path))).toEqual([]);
  });
});
