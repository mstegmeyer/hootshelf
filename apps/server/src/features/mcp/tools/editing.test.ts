import { chmodSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../../test/app.ts";
import { buildEpub } from "../../../test/epub.ts";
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

const isbn = "9783257229530";
const otherIsbn = "9783257073690";

async function setup(env: Record<string, string> = {}) {
  const app = createTestApp(env);
  const token = await app.setupAdmin();
  const send = async (path: string, body?: unknown, method = "POST") => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    expect(res.ok).toBe(true);
    // biome-ignore lint/suspicious/noExplicitAny: each route answers its own shape
    return (await res.json()) as any;
  };
  const get = (path: string) => send(path, undefined, "GET");
  const { secret } = await send("/account/api-keys", {
    name: "Agent",
    access: "write",
  });
  const { call } = await connectMcp(app.app, secret);
  const add = async (input: object): Promise<string> =>
    (await send("/books", { copy: {}, ...input })).id;
  const uploadEpub = async (bookId: string) => {
    const upload = await app.upload(token, [
      { name: "a.epub", bytes: await buildEpub({}) },
    ]);
    await send(`/books/${bookId}/files`, { upload });
  };
  return { ...app, token, call, send, get, add, uploadEpub };
}

describe("edit_book", () => {
  it("changes only what is given and names the old values", async () => {
    const { call, get, add } = await setup();
    const bookId = await add({
      title: "The Dare",
      subtitle: "A Heart-Stopping Thriller",
      authors: ["Elle Kennedy"],
      publishedYear: 2003,
      pageCount: 672,
      language: "en",
    });
    const before = await get(`/books/${bookId}`);

    expect(
      await call("edit_book", {
        bookId,
        subtitle: null,
        publishedYear: 2020,
        pageCount: 384,
        language: "en",
      }),
    ).toEqual({
      isError: false,
      data: {
        book: { id: bookId, title: "The Dare" },
        changed: {
          subtitle: { before: "A Heart-Stopping Thriller", after: null },
          publishedYear: { before: 2003, after: 2020 },
          pageCount: { before: 672, after: 384 },
        },
      },
    });
    expect(await get(`/books/${bookId}`)).toEqual({
      ...before,
      subtitle: null,
      publishedYear: 2020,
      pageCount: 384,
    });
  });

  it("names the sort name that goes with new authors, which can be put back", async () => {
    const { call, get, add } = await setup();
    const bookId = await add({
      title: "Baudolino",
      authors: ["Umberto Eco"],
      sortAs: "Eco (Baudolino)",
    });
    const { data } = await call("edit_book", {
      bookId,
      authors: ["Eco Umberto"],
    });
    expect(data.changed).toEqual({
      authors: { before: ["Umberto Eco"], after: ["Eco Umberto"] },
      sortAs: { before: "Eco (Baudolino)", after: "Umberto, Eco" },
    });
    await call("edit_book", {
      bookId,
      authors: ["Umberto Eco"],
      sortAs: "Eco (Baudolino)",
    });
    expect(await get(`/books/${bookId}`)).toMatchObject({
      authors: ["Umberto Eco"],
      sortAs: "Eco (Baudolino)",
    });
  });

  it("keeps an old description apart from the facts", async () => {
    const { call, get, add } = await setup();
    const bookId = await add({
      title: "Verbrechen und Strafe",
      description: "Dostojewski was born in Moscow.",
    });
    const { data } = await call("edit_book", {
      bookId,
      description: "A student kills a pawnbroker.",
    });
    expect(data).toEqual({
      book: { id: bookId, title: "Verbrechen und Strafe" },
      changed: {
        description: { before: "in outsideText", after: "as given" },
      },
      outsideText: { description: "Dostojewski was born in Moscow." },
    });
    expect((await get(`/books/${bookId}`)).description).toBe(
      "A student kills a pawnbroker.",
    );
    expect(
      (await call("edit_book", { bookId, description: null })).data.changed,
    ).toEqual({ description: { before: "in outsideText", after: null } });
  });

  it("sets a genre by its name and names the genres for an unknown one", async () => {
    const { call, get, add } = await setup();
    const bookId = await add({ title: "Lolita" });
    const { data } = await call("edit_book", { bookId, genre: "romance" });
    expect(data.changed).toEqual({
      genre: { before: null, after: "Romance" },
    });

    const refused = await call("edit_book", {
      bookId,
      genre: "Lepidoptery",
      publishedYear: 1955,
    });
    expect(refused).toMatchObject({
      isError: true,
      data: { error: { code: "unknown_genre" } },
    });
    expect(refused.data.error.genres).toContain("Romance");
    expect((await get(`/books/${bookId}`)).publishedYear).toBeNull();

    expect(
      (await call("edit_book", { bookId, genre: null })).data.changed,
    ).toEqual({ genre: { before: "Romance", after: null } });
  });

  it("sets a series, says when it is a new one, and never keeps a position of another", async () => {
    const { call, add } = await setup();
    const bookId = await add({ title: "The Mistake" });
    const edit = async (series: object | null) =>
      (await call("edit_book", { bookId, series })).data;

    expect(await edit({ name: "Off-Campus", position: 2 })).toEqual({
      book: { id: bookId, title: "The Mistake" },
      changed: {
        series: { before: null, after: { name: "Off-Campus", position: 2 } },
      },
      newSeries: true,
    });
    expect(await edit({ name: "off-campus" })).toEqual({
      book: { id: bookId, title: "The Mistake" },
      changed: {},
      message: expect.stringContaining("already"),
    });
    expect((await edit({ name: "Off-Campus", position: 2.5 })).changed).toEqual(
      {
        series: {
          before: { name: "Off-Campus", position: 2 },
          after: { name: "Off-Campus", position: 2.5 },
        },
      },
    );
    expect((await edit({ name: "Briar U" })).changed.series.after).toEqual({
      name: "Briar U",
      position: null,
    });
    expect((await edit(null)).changed.series).toEqual({
      before: { name: "Briar U", position: null },
      after: null,
    });
  });

  it("takes every old value back as it named it", async () => {
    const { call, get, send, add } = await setup();
    await send("/series", { name: "Dune" });
    const bookId = await add({
      title: "Dune",
      authors: ["Frank Herbert"],
      sortAs: "Herbert (Dune)",
      seriesName: "Dune",
    });
    const before = await get(`/books/${bookId}`);
    const { data } = await call("edit_book", {
      bookId,
      title: "Dune Messiah",
      subtitle: "Book two",
      authors: ["Brian Herbert"],
      narrators: ["Scott Brick"],
      publishedYear: 1969,
      pageCount: 256,
      language: "en",
      genre: "Science fiction",
      series: { name: "Dune", position: 2 },
    });
    const old = Object.fromEntries(
      Object.entries<{ before: unknown }>(data.changed).map(
        ([field, value]) => [field, value.before],
      ),
    );
    expect(Object.keys(old)).toHaveLength(10);
    await call("edit_book", { bookId, ...old });
    expect(await get(`/books/${bookId}`)).toEqual(before);
  });

  it("names only its own changes, not those of someone else meanwhile", async () => {
    const { db, call, add } = await setup();
    const bookId = await add({ title: "Momo", publishedYear: 1970 });
    db.$client.exec(
      "create trigger meanwhile after update of title on book begin update book set published_year = 1973 where id = new.id; end",
    );
    const { data } = await call("edit_book", { bookId, title: "Momo!" });
    expect(data.changed).toEqual({ title: { before: "Momo", after: "Momo!" } });
  });

  it.skipIf(process.getuid?.() === 0)(
    "tells of a change that is stored although its EPUB cannot be written",
    async () => {
      const { call, get, add, uploadEpub, ebookDir } = await setup();
      const bookId = await add({ title: "Emma", authors: ["Jane Austen"] });
      await uploadEpub(bookId);
      vi.spyOn(console, "error").mockImplementation(() => {});
      const folder = join(ebookDir, "Austen, Jane");
      chmodSync(folder, 0o555);
      try {
        expect(await call("edit_book", { bookId, title: "Emma!" })).toEqual({
          isError: false,
          data: {
            book: { id: bookId, title: "Emma!" },
            changed: { title: { before: "Emma", after: "Emma!" } },
            message: expect.stringContaining("EPUB"),
          },
        });
      } finally {
        chmodSync(folder, 0o755);
      }
      expect((await get(`/books/${bookId}`)).title).toBe("Emma!");
    },
  );

  it("adds and removes single ISBNs and keeps the others", async () => {
    const { call, get, add } = await setup();
    const darwin = "9781551113371";
    const bookId = await add({ title: "The Dare", isbns: [darwin, isbn] });
    const { data } = await call("edit_book", {
      bookId,
      addIsbns: ["978-3-257-07369-0", isbn],
      removeIsbns: ["1-55111-337-6"],
    });
    expect(data.changed.isbns.before.sort()).toEqual([darwin, isbn].sort());
    expect(data.changed.isbns.after.sort()).toEqual([otherIsbn, isbn].sort());
    expect((await get(`/books/${bookId}`)).isbns.sort()).toEqual(
      [otherIsbn, isbn].sort(),
    );
  });

  it("changes nothing for an ISBN that does not fit, and names the book that has it", async () => {
    const { call, get, add } = await setup();
    const owner = await add({ title: "Emma", isbns: [otherIsbn] });
    const bookId = await add({ title: "Momo", isbns: [isbn] });
    const before = await get(`/books/${bookId}`);
    const refusal = async (input: object) => {
      const { isError, data } = await call("edit_book", {
        bookId,
        publishedYear: 1973,
        ...input,
      });
      expect(isError).toBe(true);
      expect(await get(`/books/${bookId}`)).toEqual(before);
      return data.error;
    };
    expect(await refusal({ addIsbns: [otherIsbn] })).toMatchObject({
      code: "isbn_taken",
      book: { id: owner, title: "Emma" },
    });
    expect(
      await refusal({ addIsbns: ["9783257073690", "9783257229531"] }),
    ).toMatchObject({
      code: "invalid_isbn",
      message: expect.stringContaining('"9783257229531"'),
    });
    expect(await refusal({ removeIsbns: [otherIsbn] })).toMatchObject({
      code: "unknown_isbn",
      isbns: [isbn],
    });
    expect(
      await refusal({ addIsbns: [isbn], removeIsbns: [isbn] }),
    ).toMatchObject({ code: "validation_failed" });
  });

  it("refuses a page count below what was read, and a call without a change", async () => {
    const { call, get, send, add } = await setup();
    const bookId = await add({
      title: "Momo",
      pageCount: 300,
      startedOn: "2026-01-02",
    });
    await send(`/reading/books/${bookId}/progress`, {
      page: 200,
      date: "2026-01-03",
    });
    const before = await get(`/books/${bookId}`);
    expect(
      (
        await call("edit_book", {
          bookId,
          title: "Momo!",
          series: { name: "New" },
          pageCount: 150,
        })
      ).data.error,
    ).toMatchObject({ code: "beyond_last_page", page: 200 });
    expect(await get(`/books/${bookId}`)).toEqual(before);
    expect((await get("/series")).items).toEqual([]);
    expect((await call("edit_book", { bookId })).data.error).toMatchObject({
      code: "validation_failed",
    });
    expect(
      (await call("edit_book", { bookId, title: null })).data.error.code,
    ).toBe("validation_failed");
  });
});

const picture = async (color: string) =>
  new Uint8Array(
    await sharp({
      create: { width: 40, height: 60, channels: 3, background: color },
    })
      .jpeg()
      .toBuffer(),
  );

describe("set_cover", () => {
  async function withCover(env?: Record<string, string>) {
    const context = await setup(env);
    const { app, call } = context;
    /** Sends an image as the script does it. */
    const put = (
      { address, pass }: { address: string; pass: string },
      image: Uint8Array,
    ) => {
      const body = new FormData();
      body.set("file", new File([image as Uint8Array<ArrayBuffer>], "cover"));
      return app.request(address, {
        method: "PUT",
        headers: { authorization: `Bearer ${pass}` },
        body,
      });
    };
    const hasCover = async (bookId: string) =>
      (await call("get_book", { bookId })).data.cover;
    return { ...context, put, hasCover };
  }

  it("gives a pass and a script that set the cover of a book without one", async () => {
    const { call, add, put, hasCover } = await withCover();
    const bookId = await add({ title: "Krieg und Frieden" });
    expect(await hasCover(bookId)).toBeUndefined();

    const { data } = await call("set_cover", { bookId, from: "file" });
    expect(data.pass).toMatch(/^hootpass_/);
    expect(data.address).toBe(`http://localhost/api/v1/books/${bookId}/cover`);
    expect(data.script).toBe(`f='PATH_TO_FILE'
[ -f "$f" ] && [ -r "$f" ] && [ -s "$f" ] || { echo "not a readable file, or empty: $f" >&2; exit 1; }
answer=$(curl -sS --fail-with-body -L --max-redirs 0 -X PUT -H "Authorization: Bearer ${data.pass}" \\
  -F "file=@-;filename=cover" "${data.address}" < "$f") || { echo "$answer" >&2; exit 1; }
echo "The cover is set"`);
    expect((await put(data, await picture("red"))).status).toBe(200);
    expect(await hasCover(bookId)).toBe(true);
  });

  it("asks before it replaces a cover", async () => {
    const { call, get, add, put } = await withCover();
    const bookId = await add({ title: "Momo", isbns: [isbn] });
    const { data } = await call("set_cover", { bookId, from: "file" });
    await put(data, await picture("red"));
    const { coverUrl } = await get(`/books/${bookId}`);

    for (const from of ["file", "catalogue"]) {
      const asked = await call("set_cover", { bookId, from });
      expect(asked).toEqual({
        isError: false,
        data: {
          done: false,
          reason: "has_cover",
          message: expect.stringContaining("replace: true"),
        },
      });
    }
    expect((await get(`/books/${bookId}`)).coverUrl).toBe(coverUrl);

    const agreed = await call("set_cover", {
      bookId,
      from: "file",
      replace: true,
    });
    await put(agreed.data, await picture("blue"));
    expect((await get(`/books/${bookId}`)).coverUrl).not.toBe(coverUrl);
  });

  it("takes the catalogues' cover for the book's ISBN", async () => {
    const { call, add, hasCover } = await withCover({
      DNB_COVERS_URL: "https://portal.dnb.de/opac/mvb/cover",
    });
    const blue = await picture("blue");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const url = new URL(input);
        const { status, body, contentType } = recordedResponse(url);
        return new Response(url.pathname.endsWith("/cover") ? blue : body, {
          status,
          headers: { "content-type": contentType },
        });
      }),
    );
    const bookId = await add({ title: "Momo", isbns: [isbn] });
    expect(await call("set_cover", { bookId, from: "catalogue" })).toEqual({
      isError: false,
      data: { done: true, book: { id: bookId, title: "Momo" } },
    });
    expect(await hasCover(bookId)).toBe(true);
  });

  it("claims no cover that someone else set while no catalogue had one", async () => {
    const { db, call, add } = await withCover();
    const bookId = await add({ title: "Momo", isbns: [isbn] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        db.$client.exec("update book set cover_path = 'theirs.jpg'");
        return new Response("", { status: 404 });
      }),
    );
    const { isError, data } = await call("set_cover", {
      bookId,
      from: "catalogue",
    });
    expect(isError).toBe(true);
    expect(data.error.code).toBe("metadata_unavailable");
  });

  it("names the catalogues it did not ask when none has a cover", async () => {
    const { call, add, send } = await withCover();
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
    // Open Library's title search would find covers for this one.
    const bookId = await add({
      title: "Der Vorleser",
      authors: ["Bernhard Schlink"],
      isbns: ["9780000000002"],
    });
    const message = async () => {
      const { data } = await call("set_cover", { bookId, from: "catalogue" });
      expect(data.error.code).toBe("cover_not_found");
      return data.error.message;
    };
    expect(await message()).toBe(
      'No catalogue has a cover for this book. Not asked: Google Books (no API key), DNB covers (turned off). A search by title may find one: "Choose cover" in the app, or look_up_covers for an assistant',
    );
    await send(
      "/catalogues",
      { enabled: { openlibrary: false, dnb: false } },
      "PATCH",
    );
    expect(await message()).toBe(
      "No catalogue has a cover for this book. Not asked: Open Library (turned off), Google Books (no API key), DNB (turned off)",
    );
  });

  it("says why no catalogue gave a cover", async () => {
    const { call, add, put } = await withCover();
    const bare = await add({ title: "Momo" });
    const { data } = await call("set_cover", { bookId: bare, from: "file" });
    // Nothing to agree to where no other cover can come.
    await put(data, await picture("red"));
    const known = await add({ title: "Emma", isbns: [isbn] });
    const refusal = async (bookId: string) =>
      (await call("set_cover", { bookId, from: "catalogue" })).data.error;
    expect(await refusal(bare)).toMatchObject({
      code: "cover_not_found",
      message: expect.stringMatching(/no ISBN.*look_up_covers/),
    });
    expect(await refusal(known)).toMatchObject({
      code: "metadata_unavailable",
    });
  });
});
