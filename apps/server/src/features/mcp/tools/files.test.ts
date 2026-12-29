import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../../test/app.ts";
import { copyWithComposer, copyWithToneTags } from "../../../test/audio.ts";
import { testClock } from "../../../test/clock.ts";
import { buildEpub, buildPdf, image } from "../../../test/epub.ts";
import { connectMcp } from "../../../test/mcp.ts";
import { recordedResponse } from "../../metadata/fixtures/recorded.ts";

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
  return {
    ...app,
    token,
    clock,
    call,
    send,
    get,
    count,
    put,
    uploaded,
    fetchFile,
  };
}

/** An ID3 tag and nothing else: no album, and no length to read. */
const silent = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]);

/** The fixture's sound with a composer as its only tag. */
const composed = (composer: string) =>
  copied((to) => copyWithComposer("01 one.mp3", to, composer));

function copied(copy: (to: string) => void) {
  const folder = mkdtempSync(join(tmpdir(), "hootshelf-track-"));
  const path = join(folder, "track");
  copy(path);
  const bytes = readFileSync(path);
  rmSync(folder, { recursive: true });
  return bytes;
}

const solid = async (color: string) =>
  new Uint8Array(
    await sharp({
      create: { width: 40, height: 60, channels: 3, background: color },
    })
      .jpeg()
      .toBuffer(),
  );

/** Catalogues that know `isbn`, with a blue cover for it. */
function stubCatalogues() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL) => {
      const url = new URL(input);
      const { status, body, contentType } = recordedResponse(url);
      return new Response(
        url.pathname.endsWith("/cover") ? await solid("#0000ff") : body,
        { status, headers: { "content-type": contentType } },
      );
    }),
  );
}

/** `count` valid ISBN-13s that no book here has. */
const isbnsOf = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const digits = `97910${String(i).padStart(7, "0")}`;
    const sum = [...digits].reduce(
      (total, digit, at) => total + Number(digit) * (at % 2 ? 3 : 1),
      0,
    );
    return `${digits}${(10 - (sum % 10)) % 10}`;
  });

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
[ -f "$f" ] && [ -r "$f" ] && [ -s "$f" ] || { echo "not a readable file, or empty: $f" >&2; exit 1; }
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
      "If curl reports 401",
      "can take minutes",
    ]) {
      expect(data.next).toContain(part);
    }
  });

  it("leaves out the instructions once they are known", async () => {
    const { call } = await setup();
    const { data } = await call("start_upload", { instructions: false });
    expect(data).not.toHaveProperty("next");
    expect(data.script).toContain(data.address);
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
      fromFileOrCatalogue: {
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
    expect(data.fromFileOrCatalogue.title).toBeUndefined();
    expect(data.fromFileOrCatalogue.publishedYear).toBeUndefined();
    expect(data.fromFileOrCatalogue.authors).toEqual(["Jane Austen"]);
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

  describe("with Libation's tags", () => {
    const gretchen = (tone = {}) =>
      copied((to) =>
        copyWithToneTags(
          "book.m4b",
          to,
          {
            SUBTITLE: "Eine unmögliche Liebe",
            SERIES: "Gretchen",
            PART: "1",
            LANGUAGE: "German",
            AUDIBLE_ASIN: "3844926364",
            ...tone,
          },
          {
            "©nam": "Stay Away from Gretchen",
            "©ART": "Susanne Abel, Bob Writer - Vorwort",
          },
        ),
      );

    it("saves all of them, and creates the series", async () => {
      const { call, uploaded, get } = await setup();
      const uploadId = await uploaded(["one.m4b", gretchen()]);
      const seen = await call("look_up_book", { uploadId });
      expect(seen.data.results[0]).toMatchObject({
        title: "Stay Away from Gretchen",
        subtitle: "Eine unmögliche Liebe",
        authors: ["Susanne Abel"],
        language: "de",
        series: { name: "Gretchen", position: 1 },
        newSeries: true,
      });
      expect(seen.data.notes[0]).toContain("add_book creates it");
      const { data } = await call("add_book", { uploadId });
      expect(data).toMatchObject({
        done: true,
        newSeries: true,
        fromFileOrCatalogue: {
          subtitle: "Eine unmögliche Liebe",
          language: "de",
          series: { name: "Gretchen", position: 1 },
          isbns: ["9783844926361"],
        },
        notes: [],
      });
      expect(await get(`/books/${data.book.id}`)).toMatchObject({
        authors: ["Susanne Abel"],
        isbns: ["9783844926361"],
        series: { name: "Gretchen", position: 1 },
      });
    });

    it("takes the given subtitle and series instead", async () => {
      const { call, send, uploaded, get } = await setup();
      await send("/series", { name: "Abels Bücher" });
      const uploadId = await uploaded(["one.m4b", gretchen()]);
      const { data } = await call("add_book", {
        uploadId,
        subtitle: "Roman",
        series: { name: "abels bucher", position: 2 },
      });
      expect(data).not.toHaveProperty("newSeries");
      expect(data.fromFileOrCatalogue).not.toHaveProperty("series");
      expect(data.fromFileOrCatalogue).not.toHaveProperty("subtitle");
      expect(await get(`/books/${data.book.id}`)).toMatchObject({
        subtitle: "Roman",
        series: { name: "Abels Bücher", position: 2 },
      });
      expect((await get("/series")).items).toHaveLength(1);
    });

    it("asks about a book with the subtitle in its title", async () => {
      const { call, send, uploaded, count } = await setup();
      const known = await send("/books", {
        title: "Stay Away from Gretchen - Eine unmögliche Liebe",
        authors: ["Susanne Abel"],
        copy: {},
      });
      const uploadId = await uploaded(["one.m4b", gretchen()]);
      const { data } = await call("add_book", { uploadId });
      expect(data).toMatchObject({
        done: false,
        reason: "maybe_known",
        books: [{ id: known.id }],
      });
      expect(count("book")).toBe(1);
      expect(count("series")).toBe(0);
    });

    it("does not store a subtitle that the given title has", async () => {
      const { call, uploaded, get } = await setup();
      const uploadId = await uploaded(["one.m4b", gretchen()]);
      const title = "Stay Away from Gretchen: Eine unmögliche Liebe";
      const { data } = await call("add_book", { uploadId, title });
      expect(await get(`/books/${data.book.id}`)).toMatchObject({
        title,
        subtitle: null,
      });
    });

    it("stores the ISBN with a known book too", async () => {
      const { call, send, uploaded } = await setup();
      const known = await send("/books", { title: "Gretchen", copy: {} });
      const { data } = await call("add_to_book", {
        bookId: known.id,
        as: "file",
        uploadId: await uploaded(["one.m4b", gretchen()]),
      });
      expect(data.isbnStored).toBe("9783844926361");
    });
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
    expect(first.data.message).toContain(`a book with the ISBN ${isbn}`);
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

  it("takes the placeholder of an audiobook without an album for no title", async () => {
    const { call, uploaded, get } = await setup();
    const uploadId = await uploaded(["01.mp3", composed("Ann Reader")]);
    const seen = await call("look_up_book", { uploadId });
    expect(seen.data.results).toEqual([]);
    expect(seen.data.notes[0]).toContain("add_book needs a title");
    const without = await call("add_book", { uploadId });
    expect(without.data.error.code).toBe("title_needed");
    const { data } = await call("add_book", { uploadId, title: "Emma" });
    expect((await get(`/books/${data.book.id}`)).narrators).toEqual([
      "Ann Reader",
    ]);
  });

  it("names the file's ISBN when it is known, not the given one", async () => {
    const { call, send, uploaded } = await setup();
    await send("/books", { title: "The Reader", isbns: [isbn], copy: {} });
    const uploadId = await uploaded(["Emma.epub", await emma({ isbn })]);
    const { data } = await call("add_book", { uploadId, isbn: otherIsbn });
    expect(data.reason).toBe("known_isbn");
    expect(data.message).toContain(`a book with the ISBN ${isbn}`);
    expect(data.message).not.toContain(otherIsbn);
  });

  it("goes on with the file when the catalogues do not know the isbn", async () => {
    stubCatalogues();
    const { call, uploaded, get } = await setup();
    const uploadId = await uploaded(["Emma.epub", await emma()]);
    const { data } = await call("add_book", { uploadId, isbn: otherIsbn });
    expect(data.done).toBe(true);
    expect(data.notes[0]).toBe(
      `The catalogues do not know the given ISBN, ${otherIsbn}, so the details come from the file.`,
    );
    expect((await get(`/books/${data.book.id}`)).isbns).toEqual([otherIsbn]);
  });

  it("goes on with the file when the catalogues do not answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 })),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { call, uploaded } = await setup();
    const uploadId = await uploaded(["Emma.epub", await emma()]);
    const { data } = await call("add_book", { uploadId, isbn: otherIsbn });
    expect(data.done).toBe(true);
    expect(data.notes[0]).toContain("The catalogues did not answer");
  });

  it("takes the catalogue's details for an isbn alone", async () => {
    stubCatalogues();
    const { call, uploaded } = await setup();
    const uploadId = await uploaded(["Scan.pdf", buildPdf("scan")]);
    const unknown = await call("add_book", { uploadId, isbn: otherIsbn });
    expect(unknown.data.error.code).toBe("metadata_not_found");
    const { data } = await call("add_book", { uploadId, isbn });
    expect(data.book.title).toBe("Der Vorleser");
  });

  it("stores the given ISBN and not the file's own", async () => {
    const { call, uploaded, get } = await setup();
    const uploadId = await uploaded(["Emma.epub", await emma({ isbn })]);
    const { data } = await call("add_book", {
      uploadId,
      isbn: otherIsbn,
      title: "Emma",
    });
    expect(data.notes).toEqual([
      `The file names another ISBN, ${isbn}, which was not stored.`,
    ]);
    expect((await get(`/books/${data.book.id}`)).isbns).toEqual([otherIsbn]);
  });

  it("sets a series that the library has, and names one that it lacks", async () => {
    const { call, send, uploaded } = await setup();
    await send("/books", { title: "One", seriesName: "Novels", copy: {} });
    const series = { name: "Novels", position: "2" };
    const had = await uploaded(["a.epub", await emma({ series })]);
    const first = await call("add_book", { uploadId: had });
    expect(first.data.fromFileOrCatalogue.series).toEqual({
      name: "Novels",
      position: 2,
    });
    const lacked = await uploaded([
      "b.epub",
      await emma({ title: "Sand", series: { name: "Dunes", position: "1" } }),
    ]);
    const second = await call("add_book", { uploadId: lacked });
    expect(second.data.fromFileOrCatalogue.series).toBeUndefined();
    expect(second.data.outsideText).toEqual({
      series: { name: "Dunes", position: 1 },
    });
    expect(second.data.notes[0]).toContain("does not have");
  });

  it("keeps the file's own cover, and takes a catalogue's without one", async () => {
    stubCatalogues();
    const own = {
      data: await image("png", "#00ff00"),
      type: "image/png",
    } as const;
    for (const [cover, channel] of [
      [own, 1],
      [undefined, 2],
    ] as const) {
      const app = await setup({
        DNB_COVERS_URL: "https://portal.dnb.de/opac/mvb/cover",
      });
      const uploadId = await app.uploaded(["a.epub", await emma({ cover })]);
      const { data } = await app.call("add_book", { uploadId, isbn });
      const res = await app.request(`/api/v1/books/${data.book.id}/cover`, {
        token: app.token,
      });
      const { channels } = await sharp(await res.arrayBuffer()).stats();
      expect(channels[channel]?.mean).toBeGreaterThan(200);
    }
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

describe("narrators from an audio file's tags", () => {
  it("are cut to what a book takes", async () => {
    const { call, uploaded, get } = await setup();
    const uploadId = await uploaded(["01.mp3", composed("n".repeat(5000))]);
    const { data } = await call("add_book", { uploadId, title: "Emma" });
    const narrators = ["n".repeat(200)];
    expect((await get(`/books/${data.book.id}`)).narrators).toEqual(narrators);
    expect(
      (await call("get_book", { bookId: data.book.id })).data,
    ).toMatchObject({ narrators });
  });
});

describe("a track's title from its tags", () => {
  it("is cut", async () => {
    const { call, uploaded, get } = await setup();
    const bytes = copied((to) =>
      copyWithToneTags("book.m4b", to, {}, { "©nam": "t".repeat(5000) }),
    );
    const uploadId = await uploaded(["book.m4b", bytes]);
    const { data } = await call("add_book", { uploadId, title: "Emma" });
    const { files } = await get(`/books/${data.book.id}`);
    const { tracks } = await get(`/files/${files[0].id}/tracks`);
    expect(tracks).toMatchObject([{ title: "t".repeat(500) }]);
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
    expect(duplicate.data.error.code).toBe("duplicate_file");
    expect(duplicate.data.error.book).toEqual({
      id: known.id,
      title: "Emma",
      authors: [],
      inLibrary: true,
      copies: [expect.objectContaining({ id: expect.any(String) })],
      files: ["epub"],
    });
    expect(count("book_file")).toBe(1);
  });

  it("names what the file filled in at the book", async () => {
    const { call, send, uploaded } = await setup();
    const { id } = await send("/books", { title: "Emma", copy: {} });
    const add = async (name: string, bytes: Uint8Array) =>
      (
        await call("add_to_book", {
          bookId: id,
          as: "file",
          uploadId: await uploaded([name, bytes]),
        })
      ).data;
    const cover = { data: await solid("#ff0000"), type: "image/jpeg" as const };
    const read = await add(
      "Emma.epub",
      await emma({ cover, text: `<p>${"word ".repeat(4000)}</p>` }),
    );
    expect(read.fromFile).toEqual({
      cover: true,
      pageCount: expect.any(Number),
    });
    const heard = await add("01.mp3", composed("Ann Reader"));
    expect(heard.fromFile).toEqual({
      narrators: ["Ann Reader"],
      length: expect.stringMatching(/^\d+:\d\d:\d\d$/),
    });
    const scanned = await add("Emma.pdf", buildPdf("scan"));
    expect(scanned.fromFile).toBeUndefined();
  });

  it("says nothing of the file's ISBN that the book has", async () => {
    const { call, send, uploaded } = await setup();
    const known = await send("/books", {
      title: "Emma",
      isbns: [isbn],
      copy: {},
    });
    const { data } = await call("add_to_book", {
      bookId: known.id,
      as: "file",
      uploadId: await uploaded(["Emma.epub", await emma({ isbn })]),
      isbn: otherIsbn,
    });
    expect(data.isbnStored).toBe(otherIsbn);
    expect(data.notes).toEqual([]);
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
    expect(data.notes).toEqual([
      `The file names another ISBN, ${isbn}, which was not stored.`,
    ]);
    expect((await get(`/books/${known.id}`)).isbns).toEqual([otherIsbn]);
  });

  it("leaves out the file's ISBN that another book has, given none", async () => {
    const { call, send, uploaded, get } = await setup();
    await send("/books", { title: "The Reader", isbns: [isbn], copy: {} });
    const known = await send("/books", { title: "Emma", copy: {} });
    const uploadId = await uploaded(["Emma.epub", await emma({ isbn })]);
    const { data } = await call("add_to_book", {
      bookId: known.id,
      as: "file",
      uploadId,
    });
    expect(data.isbnStored).toBeUndefined();
    expect(data.notes[0]).toContain("another book");
    expect((await get(`/books/${known.id}`)).isbns).toEqual([]);
  });

  it("says that the file was added when its ISBN could not be stored", async () => {
    const { call, send, uploaded, get } = await setup();
    const isbns = isbnsOf(20);
    const known = await send("/books", { title: "Emma", isbns, copy: {} });
    const uploadId = await uploaded(["Emma.epub", await emma({ isbn })]);
    const { data } = await call("add_to_book", {
      bookId: known.id,
      as: "file",
      uploadId,
    });
    expect(data.error.message).toContain(
      "The file was added, but its ISBN was not stored",
    );
    const book = await get(`/books/${known.id}`);
    expect(book.files).toHaveLength(1);
    expect(book.isbns).toEqual(isbns);
  });

  it("says what became of a typed length", async () => {
    const { call, send, uploaded, get } = await setup();
    const typed = { authors: ["Anon"], duration: 36_000_000, copy: {} };
    const heard = await send("/books", { title: "Heard", ...typed });
    const first = await call("add_to_book", {
      bookId: heard.id,
      as: "file",
      uploadId: await uploaded(["01 one.mp3", track("01 one.mp3")]),
    });
    expect(first.data.notes[0]).toMatch(
      /^The book's length is now the audiobook's, .+; it was 10:00:00\.$/,
    );

    const mute = await send("/books", { title: "Mute", ...typed });
    const second = await call("add_to_book", {
      bookId: mute.id,
      as: "file",
      uploadId: await uploaded(["silent.mp3", silent]),
    });
    expect(second.data.notes[0]).toBe(
      "The book's length, 10:00:00, was removed: the audiobook's own could not be read.",
    );
    expect((await get(`/books/${mute.id}`)).duration).toBeNull();
  });

  it("names the kind of file the book has already", async () => {
    const { call, uploaded } = await setup();
    const first = await uploaded(["a.pdf", buildPdf("a")]);
    const { data } = await call("add_book", { uploadId: first, title: "Scan" });
    const second = await uploaded(["b.pdf", buildPdf("b")]);
    const taken = await call("add_to_book", {
      bookId: data.book.id,
      as: "file",
      uploadId: second,
    });
    expect(taken.data.error.message).toContain("has a PDF file already");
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
    // A client that cuts a long answer's end keeps the pass.
    expect(Object.keys(data)).toEqual([
      "pass",
      "expiresAt",
      "example",
      "files",
    ]);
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
