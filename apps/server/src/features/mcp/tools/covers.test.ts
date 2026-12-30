import { readdirSync, rmSync, truncateSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../../test/app.ts";
import { connectMcp } from "../../../test/mcp.ts";
import { recordedResponse } from "../../metadata/fixtures/recorded.ts";

// The hardest picture to compress.
const noise = { type: "gaussian", mean: 128, sigma: 60 } as const;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function setup() {
  const app = createTestApp();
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
    access: "write",
  });
  const { call } = await connectMcp(app.app, secret);
  const add = async (title: string, more: object = {}): Promise<string> =>
    (await send("/books", { title, copy: {}, ...more })).id;
  const setCover = async (
    bookId: string,
    background: string,
    [width, height]: [number, number],
  ) => {
    const image = await sharp({
      create:
        background === "noise"
          ? { width, height, channels: 3, background: "black", noise }
          : { width, height, channels: 3, background },
    })
      .png()
      .toBuffer();
    const body = new FormData();
    body.set("file", new File([new Uint8Array(image)], "cover"));
    const res = await app.app.request(`/api/v1/books/${bookId}/cover`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body,
    });
    expect(res.status).toBe(200);
  };
  return { ...app, call, send, add, setCover };
}

const look = async (picture: { data: string }) => {
  const image = sharp(Buffer.from(picture.data, "base64"));
  const { width, format } = await image.metadata();
  const { dominant } = await image.stats();
  return { width, format, isRed: dominant.r > dominant.b };
};

describe("get_covers", () => {
  it("shows small pictures in the order of the books that have one", async () => {
    const { call, add, setCover } = await setup();
    const emma = await add("Emma");
    const momo = await add("Momo");
    const dune = await add("Dune");
    await setCover(emma, "red", [600, 900]);
    await setCover(dune, "blue", [90, 140]);

    const { isError, data, pictures } = await call("get_covers", {
      bookIds: [dune, momo, emma],
    });
    expect(isError).toBe(false);
    expect(data).toEqual({
      covers: [
        { bookId: dune, title: "Dune", picture: 1, width: 90, height: 140 },
        { bookId: momo, title: "Momo" },
        { bookId: emma, title: "Emma", picture: 2, width: 600, height: 900 },
      ],
    });
    expect(pictures).toEqual([
      { type: "image", mimeType: "image/jpeg", data: expect.any(String) },
      { type: "image", mimeType: "image/jpeg", data: expect.any(String) },
    ]);
    const [first, second] = pictures as unknown as { data: string }[];
    expect(first && (await look(first))).toEqual({
      width: 90,
      format: "jpeg",
      isRed: false,
    });
    expect(second && (await look(second))).toEqual({
      width: 240,
      format: "jpeg",
      isRed: true,
    });
  });

  it("shows no more than claude.ai takes and names the books left", async () => {
    const { call, add, setCover } = await setup();
    const bookIds: string[] = [];
    for (const title of ["a", "b", "c", "d", "e", "f"]) {
      const id = await add(title);
      await setCover(id, "noise", [240, 360]);
      bookIds.push(id);
    }
    const first = await call("get_covers", { bookIds });
    const shown = first.data.covers.length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(6);
    expect(first.pictures).toHaveLength(shown);
    expect(
      JSON.stringify([first.data, first.pictures]).length,
    ).toBeLessThanOrEqual(150_000);
    expect(first.data.left).toEqual(bookIds.slice(shown));

    const second = await call("get_covers", { bookIds: first.data.left });
    expect(second.data.covers[0]).toMatchObject({
      bookId: bookIds[shown],
      picture: 1,
    });
  });

  it("answers the others when one book is unknown or its picture is gone or damaged", async () => {
    const { call, add, setCover, paths } = await setup();
    const emma = await add("Emma");
    await setCover(emma, "red", [60, 90]);
    rmSync(paths.coversDir, { recursive: true });
    const dune = await add("Dune");
    await setCover(dune, "noise", [60, 90]);
    for (const name of readdirSync(paths.coversDir)) {
      truncateSync(join(paths.coversDir, name), 900);
    }
    const momo = await add("Momo");
    await setCover(momo, "red", [60, 90]);
    const unknown = "00000000-0000-4000-8000-000000000000";

    const { isError, data, pictures } = await call("get_covers", {
      bookIds: [emma, unknown, dune, momo],
    });
    expect(isError).toBe(false);
    expect(data.covers).toEqual([
      { bookId: emma, title: "Emma", problem: "The cover file is missing" },
      { bookId: unknown, problem: "Book not found" },
      { bookId: dune, title: "Dune", problem: "The cover file is damaged" },
      { bookId: momo, title: "Momo", picture: 1, width: 60, height: 90 },
    ]);
    expect(pictures).toHaveLength(1);
  });
});

describe("look_up_covers", () => {
  const coverUrl = (id: number) =>
    `https://covers.openlibrary.org/b/id/${id}-L.jpg`;
  /** Open Library has no cover for it, but five for other editions. */
  const isbns = ["9781409150541"];

  /** Answers as recorded, with `pictureOf` for each cover's id. */
  function stubCatalogues(
    pictureOf: (id: number) => Promise<Buffer | null> = () => image(300, 450),
  ) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const url = new URL(input);
        const id = /\/b\/id\/(\d+)-L/.exec(url.pathname)?.[1];
        if (id) {
          const picture = await pictureOf(Number(id));
          return new Response(picture && new Uint8Array(picture), {
            status: picture ? 200 : 404,
            headers: { "content-type": "image/jpeg" },
          });
        }
        const { status, body, contentType } = recordedResponse(url);
        return new Response(body, {
          status,
          headers: { "content-type": contentType },
        });
      }),
    );
  }

  const image = (width: number, height: number, hard = false) =>
    sharp({
      create: {
        width,
        height,
        channels: 3,
        background: "blue",
        ...(hard && { noise }),
      },
    })
      .jpeg()
      .toBuffer();

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("shows the catalogues' covers, and set_cover takes the chosen one", async () => {
    const { call, add } = await setup();
    stubCatalogues(async (id) =>
      id === 3198415 ? null : image(id === 13446494 ? 300 : 90, 450),
    );
    const bookId = await add("Emma", { isbns, language: "de" });
    const { isError, data, pictures } = await call("look_up_covers", {
      bookId,
    });
    expect(isError).toBe(false);
    expect(data.total).toBe(5);
    expect(data).not.toHaveProperty("nextSkip");
    expect(data).not.toHaveProperty("message");
    expect(data.covers[0]).toEqual({
      url: coverUrl(3198415),
      source: "openlibrary",
      sameEdition: false,
      publishedYear: 2002,
      language: "de",
      problem: "The picture could not be loaded. Trying again may help",
    });
    expect(data.covers[1]).toEqual({
      url: expect.stringContaining("https://covers.openlibrary.org/b/id/"),
      source: "openlibrary",
      sameEdition: false,
      publishedYear: 2013,
      language: expect.any(String),
      picture: 1,
      width: 300,
      height: 450,
    });
    expect(pictures).toHaveLength(4);

    const { url } = data.covers[1];
    expect(
      await call("set_cover", { bookId, from: "catalogue", url }),
    ).toMatchObject({ isError: false, data: { done: true } });
    const asked = await call("set_cover", { bookId, from: "catalogue", url });
    expect(asked.data).toMatchObject({ done: false, reason: "has_cover" });
    const seen = await call("get_covers", { bookIds: [bookId] });
    expect(seen.data.covers).toEqual([
      { bookId, title: "Emma", picture: 1, width: 300, height: 450 },
    ]);
  });

  it("goes on where an answer was full", async () => {
    const { call, add } = await setup();
    stubCatalogues(() => image(240, 360, true));
    const bookId = await add("Emma", { isbns });
    const urls: string[] = [];
    let skip: number | undefined = 0;
    let calls = 0;
    while (skip !== undefined) {
      const { data }: Awaited<ReturnType<typeof call>> = await call(
        "look_up_covers",
        { bookId, skip },
      );
      urls.push(...data.covers.map((cover: { url: string }) => cover.url));
      skip = data.nextSkip;
      calls++;
    }
    expect(calls).toBeGreaterThan(1);
    expect(urls).toHaveLength(5);
    expect(new Set(urls).size).toBe(5);
  });

  it("loads eight pictures for one answer", async () => {
    const { call, add } = await setup();
    stubCatalogues();
    const recorded = fetch;
    vi.stubGlobal("fetch", async (input: URL) => {
      const res = await recorded(input);
      if (!input.pathname.endsWith("/editions.json")) return res;
      const { entries } = (await res.json()) as {
        entries: { covers?: number[] }[];
      };
      const twice = entries.map(({ covers, ...entry }) => ({
        ...entry,
        covers: covers?.flatMap((id) => [id, id + 1]),
      }));
      return Response.json({ entries: twice });
    });
    const bookId = await add("Emma", { isbns });
    const first = await call("look_up_covers", { bookId });
    expect(first.data).toMatchObject({ total: 10, nextSkip: 8 });
    expect(first.pictures).toHaveLength(8);
    const rest = await call("look_up_covers", { bookId, skip: 8 });
    expect(rest.data).not.toHaveProperty("nextSkip");
    expect(rest.pictures).toHaveLength(2);
  });

  it("shows a picture the way up it is stored", async () => {
    const { call, add } = await setup();
    const lying = await sharp(await image(450, 300))
      .withMetadata({ orientation: 6 })
      .toBuffer();
    stubCatalogues(async () => lying);
    const bookId = await add("Emma", { isbns });
    const { data, pictures } = await call("look_up_covers", { bookId });
    expect(data.covers[0]).toMatchObject({ width: 300, height: 450 });
    const [first] = pictures as unknown as { data: string }[];
    const shown = sharp(Buffer.from(first?.data ?? "", "base64"));
    expect(await shown.metadata()).toMatchObject({
      width: 240,
      height: 360,
    });
  });

  it("says when a book has more ISBNs than are looked up", async () => {
    const { call, add } = await setup();
    stubCatalogues();
    const more = Array.from({ length: 10 }, (_, i) => {
      const digits = `97800000001${i}`;
      const sum = [...digits].reduce(
        (total, digit, at) => total + Number(digit) * (at % 2 ? 3 : 1),
        0,
      );
      return `${digits}${(10 - (sum % 10)) % 10}`;
    });
    const bookId = await add("Emma", { isbns: [...isbns, ...more] });
    const { data } = await call("look_up_covers", { bookId });
    expect(data.message).toContain("first 10 ISBNs");
  });

  it("warns of covers that were found by title only", async () => {
    const { call, add } = await setup();
    stubCatalogues();
    const bookId = await add("Der Vorleser", {
      authors: ["Bernhard Schlink"],
      isbns: ["9780000000002"],
    });
    const { data } = await call("look_up_covers", { bookId });
    expect(data.covers).toHaveLength(2);
    expect(data.message).toContain("another book");
    expect(data.message).toContain("Google Books (no API key)");
    expect(
      vi.mocked(fetch).mock.calls.map(([url]) => String(url)),
    ).toContainEqual(expect.stringContaining("Schlink"));
  });

  it("searches by title for a book without an ISBN", async () => {
    const { call, add } = await setup();
    stubCatalogues();
    const bookId = await add("Der Vorleser", { authors: ["Bernhard Schlink"] });
    const { isError, data } = await call("look_up_covers", { bookId });
    expect(isError).toBe(false);
    expect(data.covers).toHaveLength(2);
    expect(data.message).toContain("The book has no ISBN");
    expect(data.message).toContain("another book");
    expect(data.message).not.toContain("The ISBNs gave no cover");
  });

  it("says why there is nothing to choose from", async () => {
    const { call, send, add } = await setup();
    stubCatalogues();
    // Its title search finds the recorded books whatever the title.
    await send("/catalogues", { enabled: { openlibrary: false } }, "PATCH");
    const unknown = await add("Nobody knows", { isbns: ["9780000000002"] });
    expect((await call("look_up_covers", { bookId: unknown })).data).toEqual({
      covers: [],
      total: 0,
      message:
        "No catalogue has a cover for this book. set_cover with from: file takes an image from the computer. Not asked: Open Library (turned off), Google Books (no API key), DNB covers (turned off)",
    });
    const bare = await add("Momo");
    expect((await call("look_up_covers", { bookId: bare })).data).toEqual({
      covers: [],
      total: 0,
      message: expect.stringMatching(
        /^The book has no ISBN.*Not asked: Open Library \(turned off\)/,
      ),
    });
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    expect(
      (await call("look_up_covers", { bookId: unknown })).data.message,
    ).toContain("did not answer");
  });

  it("takes no address but a catalogue's, and none for a file", async () => {
    const { call, add } = await setup();
    stubCatalogues();
    const bookId = await add("Emma", { isbns });
    for (const input of [
      { from: "catalogue", url: "http://127.0.0.1:1/cover.jpg" },
      { from: "file", url: coverUrl(3198415) },
    ]) {
      const { data } = await call("set_cover", { bookId, ...input });
      expect(data.error.code).toBe("validation_failed");
    }
    expect(fetch).not.toHaveBeenCalled();
    expect((await call("get_book", { bookId })).data.cover).toBeUndefined();
  });
});
