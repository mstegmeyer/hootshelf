import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalogues } from "../../config.ts";
import { createTestApp } from "../../test/app.ts";
import { findCovers } from "./covers.ts";
import { recordedResponse } from "./fixtures/recorded.ts";
import { downloadCover } from "./service.ts";
import type { SourceName } from "./source.ts";

/**
 * Replaces fetch with the recorded responses of the three services and returns
 * the catalogues asked, each once, leaving out the DNB cover checks. `dnbCover`
 * replaces the cover service's answer.
 */
function stubSources(
  failing: SourceName[] = [],
  dnbCover?: () => Promise<Response>,
) {
  const asked: SourceName[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL, init?: RequestInit) => {
      const url = new URL(input);
      const { source, status, body, contentType } = recordedResponse(url);
      // Each source once, in the order first asked; Open Library takes two
      // requests, and a failing one is asked again.
      if (init?.method !== "HEAD" && !asked.includes(source)) {
        asked.push(source);
      }
      if (failing.includes(source)) throw new TypeError("fetch failed");
      if (dnbCover && init?.method === "HEAD") return dnbCover();
      return new Response(body, {
        status,
        headers: { "content-type": contentType },
      });
    }),
  );
  return asked;
}

const requestedUrls = () =>
  vi.mocked(fetch).mock.calls.map(([url]) => String(url));

const dnbCovers = "https://portal.dnb.de/opac/mvb/cover";
const dnbCoverUrl = (isbn: string) => `${dnbCovers}?isbn=${isbn}`;
const previewUrl = (url: string) =>
  `/api/v1/metadata/cover?${new URLSearchParams({ url })}`;

/** The settings of the catalogues for most tests. */
const env = { GOOGLE_BOOKS_API_KEY: "test-key", DNB_COVERS_URL: dnbCovers };
const catalogues = loadCatalogues(env);

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function signedIn(settings: Record<string, string> = env) {
  const { request, setupAdmin } = createTestApp(settings);
  const token = await setupAdmin();
  return (path: string) => request(`/api/v1/metadata${path}`, { token });
}

describe("ISBN lookup", () => {
  it("asks the DNB first for the German-language group and fills gaps from the others", async () => {
    const get = await signedIn();
    const asked = stubSources();
    const res = await get("/isbn/3-257-22953-4");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      isbn13: "9783257229530",
      title: "Der Vorleser",
      subtitle: "Roman",
      authors: ["Bernhard Schlink"],
      description:
        "Ein Junge und eine ältere Frau, deren Vergangenheit ihn Jahre später einholt.",
      pageCount: 206,
      publishedYear: 1997,
      publisher: "Diogenes",
      language: "de",
      coverUrl: dnbCoverUrl("9783257229530"),
      coverPreviewUrl: previewUrl(dnbCoverUrl("9783257229530")),
      sources: ["dnb", "googlebooks"],
      matches: [],
      genreId: expect.any(String),
      format: "paperback",
      series: null,
    });
    expect(asked).toEqual(["dnb", "openlibrary", "googlebooks"]);
  });

  it("goes on without Open Library's edition record", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const url = new URL(input);
        if (url.pathname.startsWith("/isbn/")) {
          throw new TypeError("fetch failed");
        }
        const { status, body, contentType } = recordedResponse(url);
        return new Response(body, {
          status,
          headers: { "content-type": contentType },
        });
      }),
    );
    const get = await signedIn({});
    const res = await get("/isbn/9780140328721");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      title: "Fantastic Mr. Fox",
      sources: ["openlibrary"],
    });
    expect(warn).toHaveBeenCalledWith(
      "Open Library edition record not read: fetch failed",
    );
  });

  it("matches a series from Open Library by folded name or offers creating one", async () => {
    const { request, setupAdmin } = createTestApp(env);
    const token = await setupAdmin();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const url = new URL(String(input));
        if (url.hostname.includes("openlibrary")) {
          return Response.json(
            url.pathname.startsWith("/isbn/")
              ? { series: ["harry potter #2"] }
              : { "ISBN:9780747538493": { title: "Chamber of Secrets" } },
          );
        }
        return Response.json({});
      }),
    );

    const first = await request("/api/v1/metadata/isbn/9780747538493", {
      token,
    });
    expect(first.status).toBe(200);
    expect((await first.json()).series).toEqual({
      id: null,
      name: "harry potter",
      position: 2,
    });

    const created = await request("/api/v1/series", {
      method: "POST",
      token,
      body: { name: "Harry Potter" },
    });
    const seriesId = (await created.json()).id as string;

    const second = await request("/api/v1/metadata/isbn/9780747538493", {
      token,
    });
    expect(second.status).toBe(200);
    expect((await second.json()).series).toEqual({
      id: seriesId,
      name: "Harry Potter",
      position: 2,
    });
  });

  it("checks the DNB cover together with the catalogue request", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get("/isbn/9783442492114");
    expect(await res.json()).toMatchObject({
      title: "Der Teepalast",
      coverUrl: dnbCoverUrl("9783442492114"),
      sources: ["dnb"],
    });
    expect(vi.mocked(fetch).mock.calls[0]).toEqual([
      new URL(dnbCoverUrl("9783442492114")),
      expect.objectContaining({ method: "HEAD" }),
    ]);
  });

  it.each([
    ["has none", async () => new Response(null, { status: 404 })],
    [
      "answers with something else",
      async () =>
        new Response(null, { headers: { "content-type": "text/html" } }),
    ],
    [
      "fails",
      async () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("takes no DNB cover when the cover service %s", async (_, dnbCover) => {
    const get = await signedIn();
    stubSources([], dnbCover);
    const res = await get("/isbn/9783442492114");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      title: "Der Teepalast",
      coverUrl: null,
      sources: ["dnb"],
    });
  });

  it("leaves the DNB's cover service alone unless it is configured", async () => {
    const get = await signedIn({ GOOGLE_BOOKS_API_KEY: "test-key" });
    stubSources();
    const res = await get("/isbn/9783442492114");
    expect(await res.json()).toMatchObject({
      title: "Der Teepalast",
      coverUrl: null,
    });
    expect(requestedUrls()).not.toContainEqual(
      expect.stringContaining("portal.dnb.de"),
    );
  });

  it("falls back to the cover of another edition", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get("/isbn/9781409150541");
    expect(await res.json()).toMatchObject({
      title: "Deal Breaker",
      coverUrl: "https://covers.openlibrary.org/b/id/8739250-L.jpg",
      coverPreviewUrl: previewUrl(
        "https://covers.openlibrary.org/b/id/8739250-L.jpg",
      ),
      sources: ["openlibrary"],
    });
  });

  it("does not ask for another edition's cover when there is one", async () => {
    const get = await signedIn();
    stubSources();
    await get("/isbn/9780140328721");
    expect(requestedUrls()).not.toContainEqual(
      expect.stringContaining("search.json"),
    );
  });

  it("keeps the result when another edition's cover cannot be asked for", async () => {
    const get = await signedIn();
    stubSources();
    const recorded = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (String(input).includes("search.json")) {
        throw new TypeError("fetch failed");
      }
      return recorded?.(input, init) as Promise<Response>;
    });
    const res = await get("/isbn/9781409150541");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      title: "Deal Breaker",
      coverUrl: null,
    });
  });

  it("asks Open Library first for other ISBNs, then Google Books", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get("/isbn/978-0-14-032872-1");
    expect(await res.json()).toMatchObject({
      title: "Fantastic Mr. Fox",
      pageCount: 96,
      publishedYear: 1988,
      description: "Three farmers set out to catch a clever fox.",
      language: "en",
      sources: ["openlibrary", "googlebooks"],
    });
  });

  it.each([
    ["9782072895098", "bnf", "L'anomalie"],
    ["9791095373384", "bnf", "Sambala"],
    ["9788411192477", "bne", "Hábitos atómicos"],
    ["9791387729202", "bne", "El universo freudiano de Dalí"],
  ])(
    "asks the national catalogue of %s first",
    async (isbn, national, title) => {
      const get = await signedIn({});
      const asked = stubSources();
      const res = await get(`/isbn/${isbn}`);
      expect(await res.json()).toMatchObject({
        isbn13: isbn,
        title,
        sources: [national],
      });
      expect(asked.slice(0, 3)).toEqual([national, "openlibrary", "dnb"]);
    },
  );

  it.each(["9780140328721", "9783257229530", "9788806219451"])(
    "leaves the BnF and the BNE alone for %s from another country",
    async (isbn) => {
      const get = await signedIn();
      const asked = stubSources();
      await get(`/isbn/${isbn}`);
      expect(new Set(asked)).toEqual(
        new Set(["openlibrary", "googlebooks", "dnb"]),
      );
    },
  );

  it("asks the BnF for the ISBN-10 of an older book too", async () => {
    const get = await signedIn({});
    stubSources();
    const res = await get("/isbn/9782070360024");
    expect(await res.json()).toMatchObject({ title: "L'Étranger" });
    const [asked] = requestedUrls();
    expect(new URL(asked ?? "").searchParams.get("query")).toBe(
      'bib.isbn any "9782070360024 2070360024"',
    );
  });

  it("states the binding of a French and a Spanish book", async () => {
    const get = await signedIn({});
    stubSources();
    expect(await (await get("/isbn/9782072895098")).json()).toMatchObject({
      format: "paperback",
    });
    expect(await (await get("/isbn/9791387729202")).json()).toMatchObject({
      format: "hardcover",
    });
  });

  it("answers 502 when the BnF failed and the others do not know the book", async () => {
    const get = await signedIn({});
    stubSources(["bnf"]);
    expect((await get("/isbn/9782072895098")).status).toBe(502);
  });

  it("skips a failed source and logs it", async () => {
    const get = await signedIn();
    stubSources(["openlibrary"]);
    const res = await get("/isbn/9780140328721");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      title: "Fantastic Mr Fox",
      sources: ["googlebooks"],
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("openlibrary failed"),
    );
  });

  it("does not ask Google Books without an API key", async () => {
    const get = await signedIn({ DNB_COVERS_URL: dnbCovers });
    const asked = stubSources();
    await get("/isbn/9780140328721");
    expect(asked).toEqual(["openlibrary", "dnb"]);
  });

  it("follows the settings it was built with, not the environment", async () => {
    vi.stubEnv("GOOGLE_BOOKS_API_KEY", "");
    vi.stubEnv("DNB_COVERS_URL", "");
    const configured = await signedIn();
    const askedConfigured = stubSources();
    expect(
      await (await configured("/isbn/9783442492114")).json(),
    ).toMatchObject({ coverUrl: dnbCoverUrl("9783442492114") });
    expect(askedConfigured).toContain("googlebooks");

    vi.stubEnv("GOOGLE_BOOKS_API_KEY", "env-key");
    vi.stubEnv("DNB_COVERS_URL", dnbCovers);
    const unconfigured = await signedIn({});
    const asked = stubSources();
    expect(
      await (await unconfigured("/isbn/9783442492114")).json(),
    ).toMatchObject({ coverUrl: null });
    expect(asked).not.toContain("googlebooks");
    expect(requestedUrls()).not.toContainEqual(
      expect.stringContaining("portal.dnb.de"),
    );
  });

  it("answers 404 when every source answered and none knows the ISBN", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get("/isbn/9780000000002");
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({
      error: { code: "metadata_not_found" },
    });
  });

  it("answers 502 when a source failed and the others do not know the ISBN", async () => {
    const get = await signedIn();
    stubSources(["openlibrary"]);
    const res = await get("/isbn/9780000000002");
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({
      error: { code: "metadata_unavailable" },
    });
  });

  it("answers with the book when a source failed and another found it", async () => {
    const get = await signedIn();
    stubSources(["dnb"]);
    const res = await get("/isbn/9783257229530");
    expect(res.status).toBe(200);
  });

  it("answers 502 when every source failed", async () => {
    const get = await signedIn();
    stubSources(["openlibrary", "googlebooks", "dnb"]);
    const res = await get("/isbn/9780140328721");
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({
      error: { code: "metadata_unavailable" },
    });
  });

  it("rejects an invalid ISBN without asking any source", async () => {
    const get = await signedIn();
    const asked = stubSources();
    const res = await get("/isbn/9783257229531");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_isbn" } });
    expect(asked).toEqual([]);
  });
});

describe("genre and binding guesses", () => {
  async function setup() {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const call = async (path: string, method = "GET", body?: unknown) => {
      const res = await request(`/api/v1${path}`, { method, token, body });
      return res.status === 204 ? null : res.json();
    };
    const genres: { id: string; key: string }[] = (await call("/genres")).items;
    const idOf = (key: string) => genres.find((g) => g.key === key)?.id;
    stubSources();
    return { call, idOf };
  }

  it("prefills the built-in genre the categories point to", async () => {
    const { call, idOf } = await setup();
    const found = await call("/metadata/isbn/9783957334466");
    expect(found).toMatchObject({
      matches: [],
      genreId: idOf("travel-guide"),
    });
    expect(found).not.toHaveProperty("categories");
  });

  it("never guesses a built-in genre that was deleted", async () => {
    const { call, idOf } = await setup();
    await call(`/genres/${idOf("cookbook")}`, "DELETE");
    expect(await call("/metadata/isbn/9783897484832")).toMatchObject({
      genreId: null,
    });
  });

  it("still guesses a renamed built-in genre", async () => {
    const { call, idOf } = await setup();
    await call(`/genres/${idOf("cookbook")}`, "PATCH", { name: "Küche" });
    expect(await call("/metadata/isbn/9783897484832")).toMatchObject({
      genreId: idOf("cookbook"),
    });
  });

  it("states the binding, which the new copy takes", async () => {
    const { call } = await setup();
    const found = await call("/metadata/isbn/9783897484832");
    expect(found).toMatchObject({ format: "hardcover" });
    const book = await call("/books", "POST", {
      title: found.title,
      isbns: [found.isbn13],
      copy: { format: found.format },
    });
    expect(book.copies).toMatchObject([{ format: "hardcover" }]);
    expect(await call("/metadata/isbn/9781640973985")).toMatchObject({
      format: null,
    });
  });

  it("guesses nothing for a book the library already has", async () => {
    const { call } = await setup();
    const book = await call("/books", "POST", {
      title: "1000 places to see before you die",
      isbns: ["9783957334466"],
      copy: {},
    });
    // Another copy of it still takes the binding.
    expect(await call("/metadata/isbn/9783957334466")).toMatchObject({
      matches: [{ book: { id: book.id }, reason: "isbn" }],
      genreId: null,
      format: "paperback",
    });
  });
});

describe("matches in the library", () => {
  async function setup() {
    const app = createTestApp();
    const token = await app.setupAdmin();
    const call = async (
      path: string,
      method = "GET",
      body?: unknown,
      as = token,
    ) => {
      const res = await app.request(`/api/v1${path}`, {
        method,
        token: as,
        body,
      });
      return res.status === 204 ? null : res.json();
    };
    stubSources();
    return { app, call, token };
  }

  it("reports ISBN and title-author matches with copies, files, loans and reading", async () => {
    const { app, call } = await setup();
    const home = await call("/locations", "POST", { name: "Home" });
    const shelf = await call("/locations", "POST", {
      name: "Shelf A",
      parentId: home.id,
    });
    const exact = await call("/books", "POST", {
      title: "Der Vorleser",
      authors: ["Bernhard Schlink"],
      isbns: ["9783257229530"],
      copy: { locationId: shelf.id, format: "paperback" },
    });
    await call("/loans/lent", "POST", {
      copyId: exact.copies[0].id,
      contact: { name: "Tom" },
      startedOn: "2026-10-01",
    });
    await call("/loans/borrowed", "POST", {
      bookId: exact.id,
      contact: { name: "Lena" },
      startedOn: "2026-10-05",
    });
    const myReading = await call(`/reading/books/${exact.id}`, "PUT", {
      status: "reading",
      date: "2026-10-06",
    });
    // Another member's reading does not show as the signed-in user's.
    const member = await call("/users", "POST", {
      name: "Sam",
      email: "sam@example.com",
      password: "secret-password",
      role: "member",
    });
    const memberToken = (await app.signIn(member.email, "secret-password"))
      .token as string;

    const edition = await call("/books", "POST", {
      title: "der vorleser!",
      authors: [" Bernhard Schlink "],
      isbns: ["9783257073690"],
      copy: {},
    });

    const found = await call("/metadata/isbn/9783257229530");
    expect(found.matches).toEqual([
      {
        book: {
          id: exact.id,
          title: "Der Vorleser",
          authors: ["Bernhard Schlink"],
          isbns: ["9783257229530"],
          coverUrl: null,
          thumbnailUrl: null,
        },
        reason: "isbn",
        copies: [
          {
            id: exact.copies[0].id,
            format: "paperback",
            note: null,
            location: { id: shelf.id, path: ["Home", "Shelf A"] },
            loan: { contactName: "Tom", startedOn: "2026-10-01" },
          },
        ],
        files: [],
        borrowed: {
          id: expect.any(String),
          contactName: "Lena",
          startedOn: "2026-10-05",
        },
        reading: { id: myReading.current.id, status: "reading" },
      },
      {
        book: {
          id: edition.id,
          title: "der vorleser!",
          authors: ["Bernhard Schlink"],
          isbns: ["9783257073690"],
          coverUrl: null,
          thumbnailUrl: null,
        },
        reason: "title_author",
        copies: [
          {
            id: edition.copies[0].id,
            format: null,
            note: null,
            location: null,
            loan: null,
          },
        ],
        files: [],
        borrowed: null,
        reading: null,
      },
    ]);

    const asMember = await call(
      "/metadata/isbn/9783257229530",
      "GET",
      undefined,
      memberToken,
    );
    expect(asMember.matches[0].reading).toBeNull();
  });

  it("includes matches on catalogue search results", async () => {
    const { call } = await setup();
    const book = await call("/books", "POST", {
      title: "Der Vorleser",
      authors: ["Bernhard Schlink"],
      isbns: ["9783257229530"],
      copy: {},
    });
    const { items } = await call("/metadata/search?q=der%20vorleser");
    const byIsbn = items.find(
      (item: { isbn13: string }) => item.isbn13 === "9783257229530",
    );
    const otherEdition = items.find(
      (item: { isbn13: string }) => item.isbn13 === "9783257073690",
    );
    expect(byIsbn.matches).toMatchObject([
      { book: { id: book.id }, reason: "isbn" },
    ]);
    expect(otherEdition.matches).toMatchObject([
      { book: { id: book.id }, reason: "title_author" },
    ]);
    // A title-author match still guesses the genre for the case the user creates a new book.
    expect(byIsbn.genreId).toBeNull();
  });
});

describe("search", () => {
  it("leaves the BnF and the BNE alone, whose results are mostly other books", async () => {
    const get = await signedIn({});
    const asked = stubSources();
    expect((await get("/search?q=patria%20aramburu")).status).toBe(200);
    expect(asked).toEqual(["openlibrary", "dnb"]);
  });

  const dnbQueries = () =>
    requestedUrls()
      .filter((url) => url.includes("/sru/dnb"))
      .map((url) => new URL(url).searchParams.get("query"));

  it("asks the DNB for each word in titles and names only", async () => {
    const get = await signedIn();
    stubSources();
    await get(`/search?q=${encodeURIComponent('frank & "dune"')}`);
    expect(dnbQueries()).toEqual([
      '(tit all "frank" or per all "frank") and (tit all "dune" or per all "dune") and mat=books',
    ]);
  });

  it("asks the DNB by ISBN when one is typed into the search", async () => {
    const get = await signedIn();
    stubSources();
    await get("/search?q=3-257-22953-4");
    expect(dnbQueries()).toEqual(["isbn=9783257229530 and mat=books"]);
  });

  it("does not ask the DNB for a search without a word", async () => {
    const get = await signedIn();
    stubSources();
    expect((await get("/search?q=%26")).status).toBe(200);
    expect(dnbQueries()).toEqual([]);
  });

  it("combines the sources and removes duplicates", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get("/search?q=der%20vorleser");
    expect(res.status).toBe(200);
    const { items } = await res.json();
    expect(items.map((c: { isbn13: string }) => c.isbn13)).toEqual([
      "9783257229530",
      "9783257073690",
      "9783580633448",
      "9780375707971",
      "9783963232176",
      "9783150160503",
      "9786192650483",
    ]);
    expect(items[0]).toMatchObject({
      description:
        "Ein Junge und eine ältere Frau, deren Vergangenheit ihn Jahre später einholt.",
      sources: ["openlibrary", "googlebooks"],
    });
  });

  it("gives DNB results the DNB cover where there is one", async () => {
    const get = await signedIn();
    stubSources();
    const { items } = await (await get("/search?q=der%20vorleser")).json();
    const coverOf = (isbn: string) =>
      items.find((c: { isbn13: string }) => c.isbn13 === isbn).coverUrl;
    expect(coverOf("9783963232176")).toBe(dnbCoverUrl("9783963232176"));
    expect(coverOf("9786192650483")).toBeNull();
    expect(requestedUrls()).not.toContainEqual(
      expect.stringContaining("q=isbn"),
    );
  });

  it("answers 502 when every source failed", async () => {
    const get = await signedIn();
    stubSources(["openlibrary", "googlebooks", "dnb"]);
    expect((await get("/search?q=vorleser")).status).toBe(502);
  });

  it("lists what the others found when one source failed", async () => {
    const get = await signedIn();
    stubSources(["openlibrary"]);
    const res = await get("/search?q=der%20vorleser");
    expect(res.status).toBe(200);
    expect((await res.json()).items.length).toBeGreaterThan(0);
  });

  it("requires a query", async () => {
    const get = await signedIn();
    expect((await get("/search?q=%20")).status).toBe(400);
  });
});

describe("downloadCover", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

  it("downloads from a source's image host, following redirects there", async () => {
    const fetch = vi.fn(async (url: URL) =>
      url.hostname === "covers.openlibrary.org"
        ? new Response(null, {
            status: 302,
            headers: { location: "https://ia800404.us.archive.org/cover.jpg" },
          })
        : new Response(jpeg, { headers: { "content-type": "image/jpeg" } }),
    );
    vi.stubGlobal("fetch", fetch);
    const cover = await downloadCover(
      catalogues,
      "https://covers.openlibrary.org/b/id/1-L.jpg",
    );
    expect(cover).toEqual({
      bytes: Buffer.from(jpeg),
      contentType: "image/jpeg",
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks once more when the image host stalls", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1]), {
          headers: { "content-type": "image/png" },
        }),
      );
    vi.stubGlobal("fetch", fetch);
    const cover = await downloadCover(
      catalogues,
      "https://covers.openlibrary.org/b/id/1-L.jpg",
    );
    expect(cover.contentType).toBe("image/png");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("refuses other hosts, also as a redirect target", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://192.168.1.1/admin" },
        }),
    );
    vi.stubGlobal("fetch", fetch);
    await expect(
      downloadCover(catalogues, "https://example.com/a.jpg"),
    ).rejects.toThrow("example.com");
    expect(fetch).not.toHaveBeenCalled();
    await expect(
      downloadCover(catalogues, "https://books.google.com/books/content?id=1"),
    ).rejects.toThrow("192.168.1.1");
  });

  it("refuses responses that are not images", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response("<html>", { headers: { "content-type": "text/html" } }),
    );
    await expect(
      downloadCover(catalogues, "https://covers.openlibrary.org/b/id/1-L.jpg"),
    ).rejects.toThrow("not an image");
  });

  it("refuses images over the size limit", async () => {
    const big = new Uint8Array(6 * 1024 * 1024);
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(big);
              controller.close();
            },
          }),
          { headers: { "content-type": "image/png" } },
        ),
    );
    await expect(
      downloadCover(catalogues, "https://covers.openlibrary.org/b/id/1-L.jpg"),
    ).rejects.toThrow("too large");
  });

  it("allows the configured source hosts", async () => {
    const local = loadCatalogues({
      OPEN_LIBRARY_URL: "http://localhost:4010",
      DNB_COVERS_URL: "http://localhost:4020/opac/mvb/cover",
    });
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(jpeg, { headers: { "content-type": "image/jpeg" } }),
    );
    await expect(
      downloadCover(local, "http://localhost:4010/b/id/1-L.jpg"),
    ).resolves.toMatchObject({ contentType: "image/jpeg" });
    await expect(
      downloadCover(local, "http://localhost:4020/opac/mvb/cover?isbn=1"),
    ).resolves.toMatchObject({ contentType: "image/jpeg" });
    await expect(
      downloadCover(local, dnbCoverUrl("9783442492114")),
    ).rejects.toThrow("portal.dnb.de");
  });

  it("downloads from the DNB cover service", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(jpeg, {
          headers: { "content-type": "image/jpeg; charset=UTF-8" },
        }),
    );
    await expect(
      downloadCover(catalogues, dnbCoverUrl("9783442492114")),
    ).resolves.toMatchObject({ contentType: "image/jpeg" });
  });
});

describe("covers to choose from", () => {
  const coverUrl = (id: number, size = "L") =>
    `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`;

  it("lists other editions, those in the book's language first, then the newest", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get("/covers?isbns=9781409150541&language=de");
    expect(res.status).toBe(200);
    const { items, incomplete } = await res.json();
    expect(incomplete).toBe(false);
    expect(items[0]).toEqual({
      url: coverUrl(3198415),
      previewUrl: previewUrl(coverUrl(3198415, "M")),
      source: "openlibrary",
      sameEdition: false,
      publishedYear: 2002,
      language: "de",
    });
    expect(
      items.map((item: { publishedYear: number }) => item.publishedYear),
    ).toEqual([2002, 2013, 2012, 2007, 2004]);
  });

  it("puts the covers of all given ISBNs first", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get("/covers?isbns=9781409150541,9780440220442");
    const { items } = await res.json();
    expect(items[0]).toMatchObject({
      url: coverUrl(6799507),
      sameEdition: true,
    });
    expect(
      items.filter((item: { sameEdition: boolean }) => item.sameEdition),
    ).toHaveLength(1);
  });

  it("names each catalogue's cover", async () => {
    const get = await signedIn();
    stubSources();
    const { items } = await (await get("/covers?isbns=9783257229530")).json();
    const url = dnbCoverUrl("9783257229530");
    expect(items[0]).toMatchObject({
      url,
      previewUrl: previewUrl(url),
      source: "dnb",
      sameEdition: true,
    });
  });

  it("says when a catalogue did not answer", async () => {
    const get = await signedIn();
    stubSources(["openlibrary", "googlebooks", "dnb"]);
    const res = await get("/covers?isbns=9781409150541");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      items: [],
      incomplete: true,
      byTitle: false,
    });
  });

  // No catalogue knows this ISBN.
  const unknownIsbn = "9780000000002";

  it("offers covers found by title and author when the ISBN has none", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get(
      `/covers?isbns=${unknownIsbn}&title=Der+Vorleser+(Band+1)&author=B.+Bernhard+Schlink`,
    );
    const { items, byTitle } = await res.json();
    expect(byTitle).toBe(true);
    expect(items).toEqual([
      expect.objectContaining({ url: coverUrl(8782586), sameEdition: false }),
      expect.objectContaining({ url: coverUrl(12660660), sameEdition: false }),
    ]);
    expect(
      requestedUrls().map((url) => new URL(url).searchParams.get("q")),
    ).toContain("Der Vorleser Bernhard Schlink");
  });

  it("offers covers found by title and author for a book without ISBNs", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get(
      "/covers?title=Der+Vorleser&author=Bernhard+Schlink&language=de",
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      items: [
        expect.objectContaining({ url: coverUrl(8782586), sameEdition: false }),
        expect.objectContaining({
          url: coverUrl(12660660),
          sameEdition: false,
        }),
      ],
      incomplete: false,
      byTitle: true,
    });
    expect(requestedUrls()).toHaveLength(1);
  });

  it.each(["", "?title=", "?author=Bernhard+Schlink"])(
    "refuses to look for covers with neither ISBNs nor a title: '%s'",
    async (query) => {
      const get = await signedIn();
      const res = await get(`/covers${query}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({
        error: { code: "validation_failed" },
      });
    },
  );

  it("does not search by title when the ISBN has a cover", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get("/covers?isbns=9783257229530&title=Der+Vorleser");
    expect((await res.json()).byTitle).toBe(false);
    expect(requestedUrls()).not.toContainEqual(
      expect.stringContaining("q=Der"),
    );
  });

  it("does not search by title while a catalogue does not answer", async () => {
    const get = await signedIn();
    stubSources(["dnb"]);
    const res = await get(
      `/covers?isbns=${unknownIsbn}&title=Der+Vorleser&author=Bernhard+Schlink`,
    );
    expect(await res.json()).toEqual({
      items: [],
      incomplete: true,
      byTitle: false,
    });
  });

  it("does not search by title in a turned-off Open Library", async () => {
    stubSources();
    const off = {
      ...catalogues,
      enabled: {
        openlibrary: false,
        googlebooks: true,
        dnb: true,
        bnf: true,
        bne: true,
      },
    };
    await findCovers(off, [unknownIsbn], null, {
      title: "Der Vorleser",
      authors: [],
    });
    expect(requestedUrls()).not.toContainEqual(
      expect.stringContaining("openlibrary"),
    );
  });

  it.each(["", "123", "9781409150541,nope"])(
    "refuses the ISBNs '%s'",
    async (isbns) => {
      const get = await signedIn();
      const res = await get(`/covers?isbns=${isbns}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({
        error: { code: "invalid_isbn" },
      });
    },
  );
});

describe("a cover through the server", () => {
  const path = (url: string) => `/cover?${new URLSearchParams({ url })}`;

  it.each([
    dnbCoverUrl("9783257229530"),
    "https://covers.openlibrary.org/b/id/8739250-M.jpg",
  ])("delivers %s", async (url) => {
    const get = await signedIn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("image", { headers: { "content-type": "image/jpeg" } }),
      ),
    );
    const res = await get(path(url));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(await res.text()).toBe("image");
  });

  it("asks nobody for any other address", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get(path("https://covers.example.com/b/id/1-L.jpg"));
    expect(res.status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 502 when the DNB sends no image", async () => {
    const get = await signedIn();
    stubSources();
    const res = await get(path(dnbCoverUrl("9780000000002")));
    expect(res.status).toBe(502);
  });
});
