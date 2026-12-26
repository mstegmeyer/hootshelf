import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { book } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { recordedResponse } from "../metadata/fixtures/recorded.ts";
import { withFolded } from "./fold.ts";

/** The recorded catalogues answer with the DNB's covers too. */
const dnbCovers = { DNB_COVERS_URL: "https://portal.dnb.de/opac/mvb/cover" };

async function setup(env: Record<string, string> = dnbCovers) {
  const app = createTestApp(env);
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return { status: res.status, body: await res.json() };
  };
  const genreId = async (key: string) =>
    (await call("/genres")).body.items.find(
      (g: { key: string }) => g.key === key,
    )?.id;
  return { ...app, call, genreId };
}

/** The recorded catalogues, with a real image for every cover. */
async function stubCatalogues() {
  const png = await sharp({
    create: { width: 4, height: 6, channels: 3, background: "#aa5500" },
  })
    .png()
    .toBuffer();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL) => {
      const url = new URL(input);
      const { status, body, contentType } = recordedResponse(url);
      const isImage =
        /\/b\/id\/|books\/content/.test(url.pathname) ||
        (status === 200 && contentType.startsWith("image/"));
      return isImage
        ? new Response(new Uint8Array(png), {
            headers: { "content-type": "image/png" },
          })
        : new Response(body, {
            status,
            headers: { "content-type": contentType },
          });
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("updating a book from the catalogues", () => {
  it("replaces the details and genre, and with one ISBN the copies' format", async () => {
    const { call, genreId } = await setup();
    const book = (
      await call("/books", "POST", {
        title: "Kochen",
        authors: ["Someone"],
        pageCount: 12,
        isbns: ["9783897484832"],
        genreId: await genreId("humour"),
        copy: { format: "other" },
      })
    ).body;
    await call(`/books/${book.id}/copies`, "POST", {});
    await stubCatalogues();

    const res = await call(`/books/${book.id}/lookup`, "POST");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      title: "Kochen mit Bibi Blocksberg",
      subtitle:
        "Rezepte und Tricks von früh bis spät für kleine und große Küchenhexen",
      pageCount: 95,
      publishedYear: 2001,
      genre: { key: "cookbook" },
      sources: ["dnb"],
      // The DNB names no author for it, so the old one stays.
      authors: ["Someone"],
    });
    expect(
      res.body.copies.map((c: { format: string | null }) => c.format),
    ).toEqual(["hardcover", "hardcover"]);
  });

  it("keeps what the catalogues lack, and the genre without a guess", async () => {
    const { call, genreId } = await setup({
      ...dnbCovers,
      GOOGLE_BOOKS_API_KEY: "test-key",
    });
    const book = (
      await call("/books", "POST", {
        title: "Mr Fox",
        subtitle: "A note of ours",
        isbns: ["9780140328721"],
        genreId: await genreId("humour"),
        copy: {},
      })
    ).body;
    await stubCatalogues();

    const res = await call(`/books/${book.id}/lookup`, "POST");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      title: "Fantastic Mr. Fox",
      subtitle: "A note of ours",
      authors: ["Roald Dahl"],
      genre: { key: "humour" },
    });
    expect(res.body.copies[0].format).toBeNull();
  });

  it("leaves the copies alone when the book has several ISBNs", async () => {
    const { call } = await setup();
    const book = (
      await call("/books", "POST", {
        title: "Kochen",
        isbns: ["9783897484832", "9783442492114"],
        copy: { format: "paperback" },
      })
    ).body;
    await stubCatalogues();

    const res = await call(`/books/${book.id}/lookup`, "POST");

    expect(res.status).toBe(200);
    expect(res.body.copies[0].format).toBe("paperback");
  });

  it("replaces the cover and keeps a hand-made sort name while the authors stay", async () => {
    const { call } = await setup();
    const book = (
      await call("/books", "POST", {
        title: "Teepalast",
        authors: ["Elisabeth Herrmann"],
        isbns: ["9783442492114"],
        copy: {},
      })
    ).body;
    await call(`/books/${book.id}`, "PATCH", { sortAs: "Herrmann, Lisa" });
    await stubCatalogues();

    const res = await call(`/books/${book.id}/lookup`, "POST");

    expect(res.body).toMatchObject({
      title: "Der Teepalast",
      sortAs: "Herrmann, Lisa",
      coverUrl: expect.stringMatching(/^\/api\/v1\/books\/.+\/cover/),
    });

    await call(`/books/${book.id}`, "PATCH", { authors: ["E. Herrmann"] });
    const changed = await call(`/books/${book.id}/lookup`, "POST");
    expect(changed.body).toMatchObject({
      authors: ["Elisabeth Herrmann"],
      sortAs: "Herrmann, Elisabeth",
    });
  });

  it("keeps the folded title, sort key and search text in step", async () => {
    const { call, db } = await setup();
    const created = (
      await call("/books", "POST", {
        title: "Teepalast",
        authors: ["E. Herrmann"],
        isbns: ["9783442492114"],
        copy: {},
      })
    ).body;
    await stubCatalogues();

    await call(`/books/${created.id}/lookup`, "POST");

    const row = db
      .select({
        title: book.title,
        authors: book.authors,
        narrators: book.narrators,
        sortAs: book.sortAs,
        foldedTitle: book.foldedTitle,
        foldedSortKey: book.foldedSortKey,
        foldedSearchText: book.foldedSearchText,
      })
      .from(book)
      .where(eq(book.id, created.id))
      .get();
    expect(row).toMatchObject({
      title: "Der Teepalast",
      authors: ["Elisabeth Herrmann"],
    });
    expect(row).toEqual(row && withFolded(row));
  });

  it("changes nothing when no catalogue knows the book", async () => {
    const { call } = await setup();
    const book = (
      await call("/books", "POST", {
        title: "Codex",
        isbns: ["9780000000002"],
        copy: {},
      })
    ).body;
    await stubCatalogues();

    const res = await call(`/books/${book.id}/lookup`, "POST");

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: "metadata_not_found" } });
    expect((await call(`/books/${book.id}`)).body.title).toBe("Codex");
  });

  it("changes nothing when the catalogues cannot be reached", async () => {
    const { call } = await setup();
    const book = (
      await call("/books", "POST", {
        title: "Teepalast",
        isbns: ["9783442492114"],
        copy: {},
      })
    ).body;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await call(`/books/${book.id}/lookup`, "POST");

    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ error: { code: "metadata_unavailable" } });
    expect((await call(`/books/${book.id}`)).body.title).toBe("Teepalast");
  });

  it("skips shrinking pageCount below logged reading progress", async () => {
    const { call } = await setup();
    const book = (
      await call("/books", "POST", {
        title: "Old Title",
        pageCount: 200,
        isbns: ["9783897484832"],
        copy: {},
      })
    ).body;
    await call(`/reading/books/${book.id}`, "PUT", {
      status: "reading",
      date: "2026-11-01",
    });
    await call(`/reading/books/${book.id}/progress`, "POST", {
      date: "2026-11-02",
      page: 150,
    });
    await stubCatalogues();

    // Catalogue says 95 pages, which is below the logged page 150.
    const res = await call(`/books/${book.id}/lookup`, "POST");
    expect(res.status).toBe(200);
    expect(res.body.pageCount).toBe(200);
    expect(res.body.publishedYear).toBe(2001);
  });
});
