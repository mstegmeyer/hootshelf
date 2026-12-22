import { builtInGenreNameEn } from "@hootshelf/locales/built-in-genres";
import { DOMParser, type Document, type Element } from "@xmldom/xmldom";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { genre } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";
import { buildEpub, buildPdf } from "../../test/epub.ts";
import { basicAuthRateLimit } from "../app-passwords/service.ts";
import { xmlSafe } from "./xml.ts";

const ATOM_NS = "http://www.w3.org/2005/Atom";
const DC_NS = "http://purl.org/dc/terms/";
const OPENSEARCH_NS = "http://a9.com/-/spec/opensearch/1.1/";

function basicHeader(email: string, secret: string) {
  return `Basic ${Buffer.from(`${email}:${secret}`).toString("base64")}`;
}

function parseXmlStrict(xml: string): Document {
  const errors: string[] = [];
  const doc = new DOMParser({
    onError: (level, msg) => {
      errors.push(`${level}: ${msg}`);
    },
  }).parseFromString(xml, "text/xml");
  expect(errors, `XML parse errors in:\n${xml}`).toEqual([]);
  return doc;
}

const byTag = (parent: Document | Element, ns: string, name: string) => [
  ...parent.getElementsByTagNameNS(ns, name),
];

const textOf = (parent: Document | Element, ns: string, name: string) =>
  byTag(parent, ns, name)[0]?.textContent ?? null;

async function makeJpeg() {
  return sharp({
    create: {
      width: 20,
      height: 30,
      channels: 3,
      background: { r: 60, g: 120, b: 180 },
    },
  })
    .jpeg()
    .toBuffer();
}

describe("OPDS 1.2 catalogue", () => {
  async function setup(clock = testClock(1_700_000_000_000)) {
    const app = createTestApp({}, { clock });
    const token = await app.setupAdmin("reader@example.com");

    const createPassword = async (name = "KOReader", userToken = token) => {
      const res = await app.request("/api/v1/account/app-passwords", {
        method: "POST",
        token: userToken,
        body: { name },
      });
      expect(res.status).toBe(201);
      return (await res.json()) as {
        appPassword: { id: string; name: string };
        secret: string;
      };
    };

    const addEbook = async (
      fields: {
        title: string;
        authors?: string[];
        description?: string;
        language?: string;
        publishedYear?: number;
        genreId?: string;
      },
      format: "epub" | "pdf" = "epub",
    ) => {
      const bytes =
        format === "epub"
          ? buildEpub({ title: fields.title, authors: fields.authors ?? [] })
          : buildPdf();
      const upload = await app.upload(token, [
        { name: `book.${format}`, bytes },
      ]);
      const res = await app.request("/api/v1/books", {
        method: "POST",
        token,
        body: { ...fields, upload },
      });
      expect(res.status).toBe(201);
      return (await res.json()) as {
        id: string;
        title: string;
        coverUrl: string | null;
        thumbnailUrl: string | null;
        files: { id: string; format: string; url: string | null }[];
      };
    };

    const { appPassword, secret } = await createPassword();
    const auth = basicHeader("reader@example.com", secret);

    return {
      ...app,
      clock,
      token,
      appPassword,
      secret,
      auth,
      createPassword,
      addEbook,
    };
  }

  it("names a built-in genre as the apps do in English", async () => {
    const { app, db, auth, addEbook } = await setup();
    const comic = db
      .select({ id: genre.id })
      .from(genre)
      .where(eq(genre.key, "comic"))
      .get();
    await addEbook({ title: "Persepolis", genreId: comic?.id });

    const res = await app.request("/opds/genres", {
      headers: { authorization: auth },
    });
    const entries = byTag(parseXmlStrict(await res.text()), ATOM_NS, "entry");
    expect(entries.map((e) => textOf(e, ATOM_NS, "title"))).toEqual([
      builtInGenreNameEn("comic"),
    ]);
  });

  it("serves valid Atom/OPDS navigation, OpenSearch, and acquisition feeds with required elements", async () => {
    const { app, request, token, auth, addEbook } = await setup();

    const genreRes = await request("/api/v1/genres", {
      method: "POST",
      token,
      body: { name: "Sci-Fi & Fantasy" },
    });
    const genre = (await genreRes.json()) as { id: string };

    const epubBook = await addEbook({
      title: 'Dune & "Messiah" <Special>',
      authors: ["Frank Herbert", "Brian & Kevin"],
      description: "Arrakis <desert> & spice.",
      language: "en",
      publishedYear: 1965,
      genreId: genre.id,
    });

    // Attach a cover to epubBook
    const form = new FormData();
    form.append(
      "file",
      new Blob([await makeJpeg()], { type: "image/jpeg" }),
      "cover.jpg",
    );
    const coverUpload = await app.request(
      `/api/v1/books/${epubBook.id}/cover`,
      {
        method: "PUT",
        headers: { authorization: `Bearer ${token}` },
        body: form,
      },
    );
    expect(coverUpload.status).toBe(200);
    const updatedBook = (await coverUpload.json()) as {
      coverUrl: string;
      thumbnailUrl: string;
    };

    // Also add a print-only book that must NOT appear in OPDS feeds.
    const printRes = await request("/api/v1/books", {
      method: "POST",
      token,
      body: {
        title: "Paperback Only",
        authors: ["Print Author"],
        copy: { format: "paperback" },
      },
    });
    expect(printRes.status).toBe(201);

    // Root navigation feed
    const rootRes = await app.request("/opds", {
      headers: { authorization: auth },
    });
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers.get("content-type")).toContain(
      "application/atom+xml;profile=opds-catalog;kind=navigation",
    );
    const rootDoc = parseXmlStrict(await rootRes.text());
    expect(textOf(rootDoc, ATOM_NS, "title")).toBe("Hootshelf");
    const rootLinks = byTag(rootDoc, ATOM_NS, "link");
    expect(
      rootLinks.some(
        (l) =>
          l.getAttribute("rel") === "search" &&
          l.getAttribute("type") === "application/opensearchdescription+xml" &&
          l.getAttribute("href") === "/opds/opensearch.xml",
      ),
    ).toBe(true);
    const navEntries = byTag(rootDoc, ATOM_NS, "entry");
    expect(navEntries.map((e) => textOf(e, ATOM_NS, "title"))).toEqual([
      "Recently added",
      "Authors",
      "Genres",
      "My want-to-read",
    ]);

    // OpenSearch description
    const osRes = await app.request("/opds/opensearch.xml", {
      headers: { authorization: auth },
    });
    expect(osRes.status).toBe(200);
    expect(osRes.headers.get("content-type")).toContain(
      "application/opensearchdescription+xml",
    );
    const osDoc = parseXmlStrict(await osRes.text());
    const osUrl = byTag(osDoc, OPENSEARCH_NS, "Url")[0];
    expect(osUrl?.getAttribute("template")).toBe(
      "/opds/search?q={searchTerms}",
    );

    // Recently added acquisition feed
    const recentRes = await app.request("/opds/recent", {
      headers: { authorization: auth },
    });
    expect(recentRes.status).toBe(200);
    expect(recentRes.headers.get("content-type")).toContain(
      "application/atom+xml;profile=opds-catalog;kind=acquisition",
    );
    const recentDoc = parseXmlStrict(await recentRes.text());
    const entries = byTag(recentDoc, ATOM_NS, "entry");
    expect(entries).toHaveLength(1);
    const entry = entries[0];
    if (!entry) throw new Error("expected entry");
    expect(textOf(entry, ATOM_NS, "id")).toBe(`urn:uuid:${epubBook.id}`);
    expect(textOf(entry, ATOM_NS, "title")).toBe('Dune & "Messiah" <Special>');
    expect(textOf(entry, ATOM_NS, "summary")).toBe("Arrakis <desert> & spice.");
    expect(textOf(entry, DC_NS, "language")).toBe("en");
    expect(textOf(entry, DC_NS, "issued")).toBe("1965");
    expect(
      byTag(entry, ATOM_NS, "author").map((a) => textOf(a, ATOM_NS, "name")),
    ).toEqual(["Frank Herbert", "Brian & Kevin"]);

    const entryLinks = byTag(entry, ATOM_NS, "link");
    const coverLink = entryLinks.find(
      (l) => l.getAttribute("rel") === "http://opds-spec.org/image",
    );
    const thumbLink = entryLinks.find(
      (l) => l.getAttribute("rel") === "http://opds-spec.org/image/thumbnail",
    );
    const acqLink = entryLinks.find(
      (l) => l.getAttribute("rel") === "http://opds-spec.org/acquisition",
    );
    expect(coverLink?.getAttribute("href")).toBe(updatedBook.coverUrl);
    expect(thumbLink?.getAttribute("href")).toBe(updatedBook.thumbnailUrl);
    expect(acqLink?.getAttribute("href")).toBe(
      `/api/v1/files/${epubBook.files[0]?.id}`,
    );
    expect(acqLink?.getAttribute("type")).toBe("application/epub+zip");

    // Cover URL works with Basic auth
    const coverFetch = await app.request(updatedBook.coverUrl, {
      headers: { authorization: auth },
    });
    expect(coverFetch.status).toBe(200);
    expect(coverFetch.headers.get("content-type")).toBe("image/jpeg");

    // Authors navigation & books feed
    const authorsRes = await app.request("/opds/authors", {
      headers: { authorization: auth },
    });
    const authorsDoc = parseXmlStrict(await authorsRes.text());
    const authorEntries = byTag(authorsDoc, ATOM_NS, "entry");
    expect(authorEntries.map((e) => textOf(e, ATOM_NS, "title"))).toEqual([
      "Brian & Kevin",
      "Frank Herbert",
    ]);
    const herbertEntry = authorEntries[1];
    if (!herbertEntry) throw new Error("expected author entry");
    const herbertHref = byTag(herbertEntry, ATOM_NS, "link")[0]?.getAttribute(
      "href",
    );
    if (!herbertHref) throw new Error("expected author href");
    const herbertFeed = parseXmlStrict(
      await (
        await app.request(herbertHref, { headers: { authorization: auth } })
      ).text(),
    );
    expect(byTag(herbertFeed, ATOM_NS, "entry")).toHaveLength(1);

    // Genres navigation & books feed
    const genresRes = await app.request("/opds/genres", {
      headers: { authorization: auth },
    });
    const genresDoc = parseXmlStrict(await genresRes.text());
    const genreEntries = byTag(genresDoc, ATOM_NS, "entry");
    expect(genreEntries.map((e) => textOf(e, ATOM_NS, "title"))).toEqual([
      "Sci-Fi & Fantasy",
    ]);
    const genreEntry = genreEntries[0];
    if (!genreEntry) throw new Error("expected genre entry");
    const genreHref = byTag(genreEntry, ATOM_NS, "link")[0]?.getAttribute(
      "href",
    );
    if (!genreHref) throw new Error("expected genre href");
    const genreFeed = parseXmlStrict(
      await (
        await app.request(genreHref, { headers: { authorization: auth } })
      ).text(),
    );
    expect(byTag(genreFeed, ATOM_NS, "entry")).toHaveLength(1);

    // Want-to-read feed
    const emptyWant = parseXmlStrict(
      await (
        await app.request("/opds/want-to-read", {
          headers: { authorization: auth },
        })
      ).text(),
    );
    expect(byTag(emptyWant, ATOM_NS, "entry")).toHaveLength(0);

    const setWant = await request(`/api/v1/reading/books/${epubBook.id}`, {
      method: "PUT",
      token,
      body: { status: "want", date: "2026-12-21" },
    });
    expect(setWant.status).toBe(200);
    const wantFeed = parseXmlStrict(
      await (
        await app.request("/opds/want-to-read", {
          headers: { authorization: auth },
        })
      ).text(),
    );
    expect(byTag(wantFeed, ATOM_NS, "entry")).toHaveLength(1);
  });

  it("strips control characters from feed text so the feed stays valid XML", async () => {
    const { app, auth, addEbook } = await setup();
    await addEbook(
      {
        title: "Bad\u0001Title\u000B",
        authors: ["Ann\u0001 Author\u000C"],
        description: "Tab\there,\nnewline and ünïcödé 📚",
      },
      "pdf",
    );

    const res = await app.request("/opds/recent", {
      headers: { authorization: auth },
    });
    expect(res.status).toBe(200);
    const doc = parseXmlStrict(await res.text());
    const entry = byTag(doc, ATOM_NS, "entry")[0];
    if (!entry) throw new Error("expected entry");
    expect(textOf(entry, ATOM_NS, "title")).toBe("BadTitle");
    expect(
      byTag(entry, ATOM_NS, "author").map((a) => textOf(a, ATOM_NS, "name")),
    ).toEqual(["Ann Author"]);
    expect(textOf(entry, ATOM_NS, "summary")).toBe(
      "Tab\there,\nnewline and ünïcödé 📚",
    );
  });

  it("removes forbidden characters and lone surrogates from text and attribute values", () => {
    expect(xmlSafe("a\u0000b\u0008c\u000Bd\u000Ce\u000Ef\u001Fg")).toBe(
      "abcdefg",
    );
    expect(xmlSafe("x\uFFFEy\uFFFFz")).toBe("xyz");
    expect(xmlSafe("lone\uD800end\uDC00!")).toBe("loneend!");
    expect(xmlSafe("pair \u{1F4DA} kept")).toBe("pair \u{1F4DA} kept");
    expect(xmlSafe("tab\tnewline\ncarriage\r")).toBe(
      "tab\tnewline\ncarriage\r",
    );
  });

  it("paginates acquisition feeds with rel=next", async () => {
    const clock = testClock(1_700_000_000_000);
    const { app, auth, addEbook } = await setup(clock);

    await addEbook({ title: "First Book" });
    clock.advance(1000);
    await addEbook({ title: "Second Book" });
    clock.advance(1000);
    await addEbook({ title: "Third Book" });

    const page1Res = await app.request("/opds/recent?limit=2", {
      headers: { authorization: auth },
    });
    expect(page1Res.status).toBe(200);
    const page1 = parseXmlStrict(await page1Res.text());
    expect(
      byTag(page1, ATOM_NS, "entry").map((e) => textOf(e, ATOM_NS, "title")),
    ).toEqual(["Third Book", "Second Book"]);

    const nextLink = byTag(page1, ATOM_NS, "link").find(
      (l) => l.getAttribute("rel") === "next",
    );
    const nextHref = nextLink?.getAttribute("href");
    if (!nextHref) throw new Error("expected next href");

    const page2Res = await app.request(nextHref, {
      headers: { authorization: auth },
    });
    expect(page2Res.status).toBe(200);
    const page2 = parseXmlStrict(await page2Res.text());
    expect(
      byTag(page2, ATOM_NS, "entry").map((e) => textOf(e, ATOM_NS, "title")),
    ).toEqual(["First Book"]);
    expect(
      byTag(page2, ATOM_NS, "link").find(
        (l) => l.getAttribute("rel") === "next",
      ),
    ).toBeUndefined();
  });

  it("pages the authors feed by folded name and lists each author once with its count", async () => {
    const { app, auth, addEbook } = await setup();

    await addEbook({ title: "A1", authors: ["Zoë Zed", "Anna Adams"] });
    await addEbook({ title: "A2", authors: ["Anna Adams", "Bob Brown"] });
    await addEbook({ title: "A3", authors: ["Émile Zola"] });
    await addEbook({ title: "A4", authors: ["Édouard Manet", "Anna Adams"] });
    await addEbook({ title: "A5", authors: ["Zoë Zed"] });

    const fetchPage = async (href: string) => {
      const doc = parseXmlStrict(
        await (
          await app.request(href, { headers: { authorization: auth } })
        ).text(),
      );
      const next = byTag(doc, ATOM_NS, "link")
        .find((l) => l.getAttribute("rel") === "next")
        ?.getAttribute("href");
      return {
        next,
        entries: byTag(doc, ATOM_NS, "entry").map((e) => [
          textOf(e, ATOM_NS, "title"),
          textOf(e, ATOM_NS, "content"),
        ]),
      };
    };

    const pages: (string | null)[][][] = [];
    let href: string | null | undefined = "/opds/authors?limit=2";
    while (href) {
      const result = await fetchPage(href);
      pages.push(result.entries);
      href = result.next;
    }

    // Accented names sort among the plain ones, not after "Z".
    expect(pages).toEqual([
      [
        ["Anna Adams", "3 books"],
        ["Bob Brown", "1 book"],
      ],
      [
        ["Édouard Manet", "1 book"],
        ["Émile Zola", "1 book"],
      ],
      [["Zoë Zed", "2 books"]],
    ]);

    // Without a limit everything fits on one page.
    const all = await fetchPage("/opds/authors");
    expect(all.next).toBeUndefined();
    expect(all.entries).toHaveLength(5);

    const badCursor = await app.request("/opds/authors?cursor=nope", {
      headers: { authorization: auth },
    });
    expect(badCursor.status).toBe(400);
  });

  it("searches e-books using the library search", async () => {
    const { app, auth, addEbook } = await setup();
    await addEbook({ title: "Die Verwandlung", authors: ["Franz Kafka"] });
    await addEbook(
      { title: "Pride and Prejudice", authors: ["Jane Austen"] },
      "pdf",
    );

    const res = await app.request("/opds/search?q=kafka", {
      headers: { authorization: auth },
    });
    expect(res.status).toBe(200);
    const doc = parseXmlStrict(await res.text());
    const entries = byTag(doc, ATOM_NS, "entry");
    expect(entries.map((e) => textOf(e, ATOM_NS, "title"))).toEqual([
      "Die Verwandlung",
    ]);

    const pdfRes = await app.request("/opds/search?q=austen", {
      headers: { authorization: auth },
    });
    const pdfDoc = parseXmlStrict(await pdfRes.text());
    const pdfEntry = byTag(pdfDoc, ATOM_NS, "entry")[0];
    if (!pdfEntry) throw new Error("expected pdf entry");
    const acq = byTag(pdfEntry, ATOM_NS, "link").find(
      (l) => l.getAttribute("rel") === "http://opds-spec.org/acquisition",
    );
    expect(acq?.getAttribute("type")).toBe("application/pdf");
  });

  it("downloads the e-book via the acquisition link with HTTP ranges and updates lastUsedAt", async () => {
    const clock = testClock(1_700_000_000_000);
    const { app, request, token, auth, addEbook } = await setup(clock);
    const book = await addEbook({ title: "Range Book" }, "pdf");

    clock.advance(5000);
    const feedRes = await app.request("/opds/recent", {
      headers: { authorization: auth },
    });
    const feed = parseXmlStrict(await feedRes.text());
    const acqHref = byTag(feed, ATOM_NS, "link")
      .find((l) => l.getAttribute("rel") === "http://opds-spec.org/acquisition")
      ?.getAttribute("href");
    expect(acqHref).toBe(`/api/v1/files/${book.files[0]?.id}`);
    if (!acqHref) throw new Error("expected acquisition href");

    const rangeRes = await app.request(acqHref, {
      headers: { authorization: auth, range: "bytes=0-3" },
    });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("content-type")).toBe("application/pdf");
    expect(rangeRes.headers.get("content-range")).toMatch(/^bytes 0-3\/\d+$/);
    expect(await rangeRes.text()).toBe("%PDF");

    // Verify lastUsedAt was recorded
    const listRes = await request("/api/v1/account/app-passwords", { token });
    const list = (await listRes.json()) as {
      items: { lastUsedAt: number | null }[];
    };
    expect(list.items[0]?.lastUsedAt).toBe(1_700_000_005_000);
  });

  it("rejects missing auth, real account password, revoked app password, and Basic auth on non-OPDS API routes", async () => {
    const { app, request, token, appPassword, auth, addEbook } = await setup();
    const book = await addEbook({ title: "Secret Book" });
    const fileUrl = `/api/v1/files/${book.files[0]?.id}`;

    // No auth on /opds
    const noAuth = await app.request("/opds");
    expect(noAuth.status).toBe(401);
    expect(noAuth.headers.get("www-authenticate")).toContain("Basic");

    // Real account password does NOT work on /opds
    const realPw = await app.request("/opds", {
      headers: {
        authorization: basicHeader("reader@example.com", "password123"),
      },
    });
    expect(realPw.status).toBe(401);

    // Basic auth is NOT accepted on other /api/v1 routes
    const apiBooks = await app.request("/api/v1/books", {
      headers: { authorization: auth },
    });
    expect(apiBooks.status).toBe(401);

    const apiSession = await app.request("/api/v1/session", {
      headers: { authorization: auth },
    });
    expect(apiSession.status).toBe(401);

    const apiFileDelete = await app.request(fileUrl, {
      method: "DELETE",
      headers: { authorization: auth },
    });
    expect(apiFileDelete.status).toBe(401);

    // Revoke app password
    const revoke = await request(
      `/api/v1/account/app-passwords/${appPassword.id}`,
      { method: "DELETE", token },
    );
    expect(revoke.status).toBe(204);

    // Revoked app password is rejected on /opds and on file downloads
    expect(
      (await app.request("/opds", { headers: { authorization: auth } })).status,
    ).toBe(401);
    expect(
      (await app.request(fileUrl, { headers: { authorization: auth } })).status,
    ).toBe(401);
  });

  it("rate-limits repeated Basic auth failures and resets after the window", async () => {
    const clock = testClock(1_700_000_000_000);
    const { app, auth } = await setup(clock);
    const badAuth = basicHeader("reader@example.com", "wrong-secret");

    for (let i = 0; i < basicAuthRateLimit.maxFailures; i++) {
      const res = await app.request("/opds", {
        headers: { authorization: badAuth },
      });
      expect(res.status).toBe(401);
    }

    const limited = await app.request("/opds", {
      headers: { authorization: auth },
    });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);

    clock.advance(basicAuthRateLimit.windowMs + 1);
    const afterWindow = await app.request("/opds", {
      headers: { authorization: auth },
    });
    expect(afterWindow.status).toBe(200);
  });
});

describe("OPDS asset requests with HEAD", () => {
  async function setup(clock = testClock(1_700_000_000_000)) {
    const app = createTestApp({}, { clock });
    const token = await app.setupAdmin("reader@example.com");

    const createRes = await app.request("/api/v1/account/app-passwords", {
      method: "POST",
      token,
      body: { name: "KOReader" },
    });
    expect(createRes.status).toBe(201);
    const { secret } = (await createRes.json()) as { secret: string };
    const auth = basicHeader("reader@example.com", secret);

    const upload = await app.upload(token, [
      { name: "book.pdf", bytes: buildPdf() },
    ]);
    const bookRes = await app.request("/api/v1/books", {
      method: "POST",
      token,
      body: { title: "Head Book", upload },
    });
    expect(bookRes.status).toBe(201);
    const book = (await bookRes.json()) as {
      id: string;
      files: { id: string }[];
    };
    const fileId = book.files[0]?.id;
    if (!fileId) throw new Error("expected a file");

    const form = new FormData();
    form.append(
      "file",
      new Blob([await makeJpeg()], { type: "image/jpeg" }),
      "cover.jpg",
    );
    const coverRes = await app.app.request(`/api/v1/books/${book.id}/cover`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    expect(coverRes.status).toBe(200);

    return {
      ...app,
      clock,
      auth,
      bookId: book.id,
      fileUrl: `/api/v1/files/${fileId}`,
      coverUrl: `/api/v1/books/${book.id}/cover`,
    };
  }

  it("answers HEAD for an e-book file and a cover with a valid app password, without a body", async () => {
    const { app, auth, fileUrl, coverUrl } = await setup();

    const file = await app.request(fileUrl, {
      method: "HEAD",
      headers: { authorization: auth },
    });
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("application/pdf");
    expect(Number(file.headers.get("content-length"))).toBeGreaterThan(0);
    expect(await file.text()).toBe("");

    const cover = await app.request(coverUrl, {
      method: "HEAD",
      headers: { authorization: auth },
    });
    expect(cover.status).toBe(200);
    expect(cover.headers.get("content-type")).toBe("image/jpeg");
    expect(await cover.text()).toBe("");
  });

  it("refuses HEAD with a wrong app password and counts it against the rate limit", async () => {
    const { app, auth, fileUrl } = await setup();
    const badAuth = basicHeader("reader@example.com", "wrong-secret");

    for (let i = 0; i < basicAuthRateLimit.maxFailures; i++) {
      const res = await app.request(fileUrl, {
        method: "HEAD",
        headers: { authorization: badAuth },
      });
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain("Basic");
    }

    const limited = await app.request(fileUrl, {
      method: "HEAD",
      headers: { authorization: auth },
    });
    expect(limited.status).toBe(429);
  });

  it("does not accept Basic auth on HEAD for other /api/v1 routes", async () => {
    const { app, auth, bookId } = await setup();

    const books = await app.request("/api/v1/books", {
      method: "HEAD",
      headers: { authorization: auth },
    });
    expect(books.status).toBe(401);

    const book = await app.request(`/api/v1/books/${bookId}`, {
      method: "HEAD",
      headers: { authorization: auth },
    });
    expect(book.status).toBe(401);
  });
});
