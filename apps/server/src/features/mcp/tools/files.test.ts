import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../../test/app.ts";
import { testClock } from "../../../test/clock.ts";
import { buildEpub, buildPdf, image } from "../../../test/epub.ts";
import { connectMcp } from "../../../test/mcp.ts";

// No catalogue knows anything here.
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("", { status: 404 })),
  );
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const start = Date.parse("2026-12-29T02:00:00Z");
const isbn = "9783257229530";
const otherIsbn = "9783257073690";

const track = (name: string) =>
  readFileSync(
    join(import.meta.dirname, "..", "..", "audiobooks", "fixtures", name),
  );

async function setup(env: Record<string, string> = {}) {
  const clock = testClock(start);
  const app = createTestApp(env, { clock });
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
  const count = (table: string) =>
    app.db.$client.prepare(`select id from ${table}`).all().length;

  /** One piece, sent as the script does it. */
  const put = (
    upload: { address: string; pass: string },
    name: string,
    bytes: Uint8Array,
    offset = 0,
    total = bytes.length,
  ) => {
    const query = new URLSearchParams({
      name,
      offset: String(offset),
      total: String(total),
    });
    return app.app.request(`${upload.address}?${query}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${upload.pass}`,
        "content-type": "application/octet-stream",
      },
      body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
    });
  };
  /** A new upload that holds the files; returns its id. */
  const uploaded = async (...files: [string, Uint8Array][]) => {
    const { data } = await call("start_upload");
    for (const [name, bytes] of files) {
      expect((await put(data, name, bytes)).status).toBe(200);
    }
    return data.uploadId as string;
  };
  const fetchFile = (address: string, pass: string) =>
    app.app.request(address, {
      headers: { authorization: `Bearer ${pass}` },
    });
  return { ...app, clock, call, send, get, count, put, uploaded, fetchFile };
}

const emma = (more: Parameters<typeof buildEpub>[0] = {}) =>
  buildEpub({ title: "Emma", authors: ["Jane Austen"], ...more });

describe("start_upload", () => {
  it("gives an address, a pass and the script", async () => {
    const { call } = await setup();
    const { isError, data } = await call("start_upload");
    expect(isError).toBe(false);
    const address = `http://localhost/api/v1/uploads/${data.uploadId}/files`;
    expect(data).toMatchObject({
      address,
      pass: expect.stringMatching(/^hootpass_/),
      expiresAt: "2026-12-29T03:00:00.000Z",
      pieceBytes: 16_777_216,
      files: [],
    });
    expect(data.script).toBe(`f='PATH_TO_FILE'; o=0
[ -s "$f" ] || { echo "missing or empty: $f" >&2; exit 1; }
size=$(wc -c < "$f" | tr -d ' ')
while [ "$o" -lt "$size" ]; do
  tail -c +$((o + 1)) "$f" | head -c 16777216 | curl -sS --fail-with-body -L --max-redirs 0 -X PUT \\
    -H "Authorization: Bearer ${data.pass}" -H "Content-Type: application/octet-stream" \\
    --url-query "name=$(basename "$f")" --url-query "offset=$o" --url-query "total=$size" \\
    --data-binary @- "${address}" || exit 1
  o=$((o + 16777216))
done`);
    for (const part of [
      "'\\''",
      "BASE_URL",
      "before any VTT files",
      "compare tracks",
    ]) {
      expect(data.next).toContain(part);
    }
  });

  it("uses BASE_URL in addresses, else the request's", async () => {
    const plain = await setup();
    const set = await setup({ BASE_URL: "https://books.example/shelf/" });
    for (const [app, root] of [
      [plain, "http://localhost"],
      [set, "https://books.example/shelf"],
    ] as const) {
      const { data } = await app.call("start_upload");
      expect(data.address).toBe(
        `${root}/api/v1/uploads/${data.uploadId}/files`,
      );
      expect(data.script).toContain(`"${data.address}"`);
    }
  });

  it("goes on with an upload after its pass ended", async () => {
    const { call, clock, put, get } = await setup();
    const bytes = await emma({ text: `<p>${"long ".repeat(2000)}</p>` });
    const { data: first } = await call("start_upload");
    const half = 1000;
    expect(
      (await put(first, "Emma.epub", bytes.subarray(0, half), 0, bytes.length))
        .status,
    ).toBe(200);

    clock.advance(2 * 60 * 60 * 1000);
    const rest = bytes.subarray(half);
    const late = await put(first, "Emma.epub", rest, half, bytes.length);
    expect(late.status).toBe(401);

    const { data } = await call("start_upload", { uploadId: first.uploadId });
    expect(data.uploadId).toBe(first.uploadId);
    expect(data.pass).not.toBe(first.pass);
    expect(data.files).toEqual([
      { name: "Emma.epub", size: half, complete: false },
    ]);
    expect(
      await (await put(data, "Emma.epub", rest, half, bytes.length)).json(),
    ).toEqual({ size: bytes.length, complete: true });
    expect((await get(`/uploads/${data.uploadId}`)).contents.size).toBe(
      bytes.length,
    );
  });

  it("names a file as it was sent", async () => {
    const { call, uploaded } = await setup();
    const uploadId = await uploaded(["Emma: a novel?.epub", await emma()]);
    const { data } = await call("start_upload", { uploadId });
    expect(data.files[0].name).toBe("Emma: a novel?.epub");
  });

  it("says that an upload is gone", async () => {
    const { call } = await setup();
    const { isError, data } = await call("start_upload", {
      uploadId: "00000000-0000-4000-8000-000000000000",
    });
    expect(isError).toBe(true);
    expect(data.error.code).toBe("not_found");
    expect(data.error.message).toContain("search_library");
  });
});

describe("look_up_book with an upload", () => {
  it("tells what an EPUB holds", async () => {
    const { call, uploaded } = await setup();
    const bytes = await emma({ isbn });
    const uploadId = await uploaded(["Emma.epub", bytes]);
    const { data } = await call("look_up_book", { uploadId });
    expect(data).toEqual({
      upload: { kind: "ebook", format: "epub", size: bytes.length },
      results: [
        expect.objectContaining({
          isbn,
          title: "Emma",
          authors: ["Jane Austen"],
          known: [],
        }),
      ],
    });
  });

  it("names DRM, and a file without a title", async () => {
    const { call, uploaded } = await setup();
    const drm = await uploaded([
      "Emma.epub",
      await emma({ encryption: "drm" }),
    ]);
    const first = await call("look_up_book", { uploadId: drm });
    expect(first.data.upload.isProtected).toBe(true);
    const pdf = await uploaded(["Scan.pdf", buildPdf("scan")]);
    const second = await call("look_up_book", { uploadId: pdf });
    expect(second.data.results).toEqual([]);
    expect(second.data.notes[0]).toContain("add_book needs a title");
  });

  it("gives the sizes held of an upload that is not complete", async () => {
    const { call, put } = await setup();
    const { data } = await call("start_upload");
    const none = await call("look_up_book", { uploadId: data.uploadId });
    expect(none.data.error).toMatchObject({
      code: "upload_incomplete",
      files: [],
    });
    const bytes = await emma();
    await put(data, "Emma.epub", bytes.subarray(0, 100), 0, bytes.length);
    const some = await call("look_up_book", { uploadId: data.uploadId });
    expect(some.data.error).toMatchObject({
      code: "upload_incomplete",
      files: [{ name: "Emma.epub", size: 100, complete: false }],
    });
  });
});

describe("add_book with an upload", () => {
  it("uploads an EPUB and adds it as a book", async () => {
    const { call, uploaded, get, count } = await setup();
    const uploadId = await uploaded([
      "Emma.epub",
      await emma({ isbn, language: "en" }),
    ]);
    const { data } = await call("add_book", { uploadId });
    expect(data).toMatchObject({
      done: true,
      book: { title: "Emma", authors: ["Jane Austen"] },
      file: { format: "epub" },
      fromFile: {
        title: "Emma",
        authors: ["Jane Austen"],
        language: "en",
        isbns: [isbn],
      },
      notes: [],
    });
    const book = await get(`/books/${data.book.id}`);
    expect(book.files).toMatchObject([{ id: data.file.id }]);
    expect(book.copies).toEqual([]);

    const again = await call("add_book", { uploadId });
    expect(again.data.error.code).toBe("not_found");
    expect(again.data.error.message).toContain("search_library");
    expect(count("book")).toBe(1);
  });

  it("lets what is given win over the file", async () => {
    const { call, uploaded, get } = await setup();
    const uploadId = await uploaded(["Emma.epub", await emma()]);
    const { data } = await call("add_book", {
      uploadId,
      title: "Emma, annotated",
      publishedYear: 1815,
      startReading: true,
      day: "2026-12-29",
    });
    expect(data.fromFile.title).toBeUndefined();
    expect(data.fromFile.publishedYear).toBeUndefined();
    expect(data.fromFile.authors).toEqual(["Jane Austen"]);
    expect(data.reading).toEqual({
      status: "reading",
      startedOn: "2026-12-29",
    });
    const book = await get(`/books/${data.book.id}`);
    expect(book).toMatchObject({
      title: "Emma, annotated",
      publishedYear: 1815,
    });
  });

  it("adds a PDF only with a title", async () => {
    const { call, uploaded, count } = await setup();
    const uploadId = await uploaded(["Scan.pdf", buildPdf("scan")]);
    const without = await call("add_book", { uploadId });
    expect(without.data.error.code).toBe("title_needed");
    expect(count("book")).toBe(0);
    const { data } = await call("add_book", { uploadId, title: "Scan" });
    expect(data).toMatchObject({ done: true, file: { format: "pdf" } });
  });

  it("adds an audiobook by its tags", async () => {
    const { call, uploaded, get } = await setup();
    const uploadId = await uploaded(
      ["01 one.mp3", track("01 one.mp3")],
      ["02 two.mp3", track("02 two.mp3")],
    );
    const seen = await call("look_up_book", { uploadId });
    expect(seen.data.upload).toMatchObject({ kind: "audiobook", tracks: 2 });
    expect(seen.data.upload.length).toMatch(/^\d+:\d\d:\d\d$/);
    const { data } = await call("add_book", { uploadId });
    expect(data.file.format).toBe("audio");
    expect((await get(`/books/${data.book.id}`)).files).toHaveLength(1);
  });

  it("asks when the upload's book is known", async () => {
    const { call, send, uploaded, count } = await setup();
    const known = await send("/books", {
      title: "Emma",
      authors: ["Jane Austen"],
      copy: {},
    });
    const uploadId = await uploaded(["Emma.epub", await emma()]);
    const first = await call("add_book", { uploadId });
    expect(first.data).toMatchObject({
      done: false,
      reason: "maybe_known",
      books: [{ id: known.id }],
    });
    expect(first.data.message).toContain("as: file and this uploadId");
    expect(count("book")).toBe(1);

    const other = await call("add_book", {
      uploadId,
      differentFrom: [known.id],
    });
    expect(other.data.done).toBe(true);
    expect(count("book")).toBe(2);
  });

  it("asks about the file's own ISBN, and leaves it out of another book", async () => {
    const { call, send, uploaded, get } = await setup();
    const known = await send("/books", {
      title: "The Reader",
      isbns: [isbn],
      copy: {},
    });
    const uploadId = await uploaded(["Emma.epub", await emma({ isbn })]);
    const first = await call("add_book", { uploadId });
    expect(first.data).toMatchObject({
      done: false,
      reason: "known_isbn",
      book: { id: known.id },
    });
    const { data } = await call("add_book", {
      uploadId,
      differentFrom: [known.id],
    });
    expect(data.done).toBe(true);
    expect(data.notes[0]).toContain("was not stored");
    expect((await get(`/books/${data.book.id}`)).isbns).toEqual([]);
  });

  it("adds it once when called twice at once", async () => {
    const { call, uploaded, count } = await setup();
    const uploadId = await uploaded(["Emma.epub", await emma()]);
    await Promise.all([
      call("add_book", { uploadId }),
      call("add_book", { uploadId }),
    ]);
    expect(count("book")).toBe(1);
  });

  it("takes either as or uploadId, and no copy or loan with an upload", async () => {
    const { call } = await setup();
    const uploadId = "00000000-0000-4000-8000-000000000000";
    for (const [args, part] of [
      [{ title: "Emma" }, "as"],
      [{ title: "Emma", as: "owned", uploadId }, "as"],
      [{ uploadId, format: "hardcover" }, "format"],
      [{ uploadId, person: "Ann" }, "person"],
      [{ uploadId, day: "2026-12-29" }, "day"],
    ] as const) {
      const { data } = await call("add_book", args);
      expect(data.error.code, part).toBe("validation_failed");
      expect(data.error.message).toContain(part);
    }
  });
});

describe("add_to_book with a file", () => {
  it("adds a file to a known book and stores nothing twice", async () => {
    const { call, send, uploaded, get, count } = await setup();
    const known = await send("/books", { title: "Emma", copy: {} });
    const bytes = await emma({ isbn });
    const uploadId = await uploaded(["Emma.epub", bytes]);
    const args = { bookId: known.id, as: "file", uploadId };
    const { data } = await call("add_to_book", args);
    expect(data).toMatchObject({
      done: true,
      book: { id: known.id },
      file: { format: "epub" },
      isbnStored: isbn,
    });
    expect((await get(`/books/${known.id}`)).isbns).toEqual([isbn]);

    const again = await call("add_to_book", args);
    expect(again.data.error).toMatchObject({
      code: "not_found",
      files: ["epub"],
    });

    const second = await uploaded(["Other.epub", await emma({ text: "<p/>" })]);
    const taken = await call("add_to_book", { ...args, uploadId: second });
    expect(taken.data.error.code).toBe("format_exists");
    expect(taken.data.error.message).toContain("in the app");

    const other = await send("/books", { title: "Persuasion", copy: {} });
    const same = await uploaded(["Emma.epub", bytes]);
    const duplicate = await call("add_to_book", {
      bookId: other.id,
      as: "file",
      uploadId: same,
    });
    expect(duplicate.data.error).toMatchObject({
      code: "duplicate_file",
      book: { id: known.id, title: "Emma" },
    });
    expect(count("book_file")).toBe(1);
  });

  it("leaves out the file's ISBN that another book has", async () => {
    const { call, send, uploaded, get } = await setup();
    await send("/books", { title: "The Reader", isbns: [isbn], copy: {} });
    const known = await send("/books", { title: "Emma", copy: {} });
    const uploadId = await uploaded(["Emma.epub", await emma({ isbn })]);
    const { data } = await call("add_to_book", {
      bookId: known.id,
      as: "file",
      uploadId,
      isbn: otherIsbn,
    });
    expect(data.isbnStored).toBe(otherIsbn);
    expect(data.notes[0]).toContain("another book");
    expect((await get(`/books/${known.id}`)).isbns).toEqual([otherIsbn]);
  });

  it("takes uploadId with file only, and nothing of a copy or a loan", async () => {
    const { call } = await setup();
    const id = "00000000-0000-4000-8000-000000000000";
    for (const [args, part] of [
      [{ as: "file" }, "uploadId"],
      [{ as: "copy", uploadId: id }, "uploadId"],
      [{ as: "file", uploadId: id, format: "hardcover" }, "format"],
      [{ as: "file", uploadId: id, day: "2026-12-29" }, "day"],
      [{ as: "file", uploadId: id, differentFrom: [id] }, "differentFrom"],
    ] as const) {
      const { data } = await call("add_to_book", { bookId: id, ...args });
      expect(data.error.code, part).toBe("validation_failed");
      expect(data.error.message).toContain(part);
    }
  });
});

describe("get_download", () => {
  const added = async (
    app: Awaited<ReturnType<typeof setup>>,
    files: [string, Uint8Array][],
    title?: string,
  ) => {
    const uploadId = await app.uploaded(...files);
    const { data } = await app.call("add_book", { uploadId, title });
    return data.file.id as string;
  };

  it("gives an e-book back byte for byte", async () => {
    const app = await setup();
    const cover = { data: await image("png"), type: "image/png" } as const;
    const bytes = await emma({ cover });
    const fileId = await added(app, [["Emma.epub", bytes]]);
    const { data } = await app.call("get_download", { fileId });
    const address = `http://localhost/api/v1/files/${fileId}`;
    expect(data).toEqual({
      files: [{ name: "Emma.epub", address, size: expect.any(Number) }],
      pass: expect.stringMatching(/^hootpass_/),
      expiresAt: "2026-12-29T03:00:00.000Z",
      example: `curl -f -sS -L --max-redirs 0 -o "book.epub" -H "Authorization: Bearer ${data.pass}" "${address}"`,
    });
    const res = await app.fetchFile(address, data.pass);
    const got = Buffer.from(await res.arrayBuffer());
    const [stored] = readdirSync(app.ebookDir, { recursive: true })
      .map(String)
      .filter((path) => path.endsWith(".epub"));
    expect(got).toEqual(readFileSync(join(app.ebookDir, stored ?? "")));
    expect(data.files[0].size).toBe(got.length);
  });

  it("lists an audiobook's tracks", async () => {
    const app = await setup();
    const fileId = await added(app, [
      ["01 one.mp3", track("01 one.mp3")],
      ["02 two.mp3", track("02 two.mp3")],
    ]);
    const { data } = await app.call("get_download", { fileId });
    expect(data.files).toEqual(
      [0, 1].map((position) => ({
        name: expect.stringMatching(new RegExp(`^0${position + 1} .+\\.mp3$`)),
        address: `http://localhost/api/v1/files/${fileId}/tracks/${position}`,
        size: expect.any(Number),
      })),
    );
    expect(data.example).toContain('-o "01.mp3"');
    expect(data.example).toContain(`"${data.files[0].address}"`);
    for (const file of data.files) {
      const res = await app.fetchFile(file.address, data.pass);
      expect((await res.arrayBuffer()).byteLength).toBe(file.size);
    }
  });

  it("names an M4B's file with its ending", async () => {
    const app = await setup();
    const fileId = await added(app, [["book.m4b", track("book.m4b")]]);
    const { data } = await app.call("get_download", { fileId });
    expect(data.files[0].name).toMatch(/^01 .+\.m4b$/);
    expect(data.example).toContain('-o "01.m4b"');
  });

  it("keeps a title's signs out of names and the command", async () => {
    const app = await setup();
    const title = "-$(rm -rf ~) `x` \"q\" 'é';\n| Große Bücher";
    const fileId = await added(app, [["a.pdf", buildPdf("a")]], title);
    const { data } = await app.call("get_download", { fileId });
    expect(data.files[0].name).toBe("rm -rf x q é Große Bücher.pdf");
    expect(data.example).toContain('-o "book.pdf"');
    expect(data.example).not.toContain("Große");
  });

  it("serves a key that only reads", async () => {
    const app = await setup();
    const fileId = await added(app, [["Emma.epub", await emma()]]);
    const { secret } = await app.send("/account/api-keys", {
      name: "Reader",
      access: "read",
    });
    const reader = await connectMcp(app.app, secret);
    const { data } = await reader.call("get_download", { fileId });
    expect((await app.fetchFile(data.files[0].address, data.pass)).status).toBe(
      200,
    );
  });

  it("says that a file is missing on the disk", async () => {
    const app = await setup();
    const fileId = await added(app, [["Emma.epub", await emma()]]);
    rmSync(app.ebookDir, { recursive: true });
    const { isError, data } = await app.call("get_download", { fileId });
    expect(isError).toBe(true);
    expect(data.error.code).toBe("file_missing");
    expect(data.error.message).toContain("missing on the server's disk");
  });
});
