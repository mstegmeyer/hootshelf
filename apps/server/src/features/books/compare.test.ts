import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { book } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { lookupIsbn } from "../metadata/service.ts";
import type { Candidate } from "../metadata/source.ts";

vi.mock("../metadata/service.ts", async (original) => ({
  ...(await original<typeof import("../metadata/service.ts")>()),
  lookupIsbn: vi.fn(),
}));

const candidate: Candidate = {
  isbn13: "9783897484832",
  title: "Dune's Heir - Part Two",
  subtitle: "The second part",
  authors: ["Frank Herbert", "Brian Herbert"],
  description: "Sand.\nMore sand.",
  pageCount: 884,
  publishedYear: 2005,
  publisher: null,
  language: "en",
  coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
  sources: ["openlibrary"],
  categories: ["Science fiction"],
  bindings: ["Hardcover"],
  series: { name: "Dune", position: 2 },
};

const answers = (found: Partial<Candidate> | "not_found" | "unavailable") =>
  vi
    .mocked(lookupIsbn)
    .mockResolvedValue(
      typeof found === "string" ? found : { ...candidate, ...found },
    );

beforeEach(() => {
  answers({});
});

async function setup(details: Record<string, unknown> = {}) {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    const answer = res.status === 204 ? null : await res.json();
    return { status: res.status, body: answer };
  };
  const added = await call("/books", "POST", {
    title: candidate.title,
    subtitle: candidate.subtitle,
    authors: candidate.authors,
    description: candidate.description,
    pageCount: candidate.pageCount,
    publishedYear: candidate.publishedYear,
    language: candidate.language,
    isbns: [candidate.isbn13],
    copy: {},
    ...details,
  });
  const id: string = added.body.id;
  const compare = () => call(`/books/${id}/compare`, "POST");
  const genres = (await call("/genres")).body.items as {
    id: string;
    key: string;
  }[];
  const genreId = genres.find((g) => g.key === "science-fiction")?.id;
  return { ...app, call, id, compare, genreId };
}

describe("comparing a book with the catalogues", () => {
  it("names only what differs, with the genre as an id", async () => {
    const { compare, genreId } = await setup({
      title: "Dune",
      pageCount: null,
    });

    expect(await compare()).toEqual({
      status: 200,
      body: {
        mine: { title: "Dune", pageCount: null, genreId: null },
        theirs: { title: candidate.title, pageCount: 884, genreId },
        sources: ["openlibrary"],
      },
    });
  });

  it("changes nothing", async () => {
    const { compare, call, id, db } = await setup({ title: "Dune" });
    const stored = () => db.select().from(book).where(eq(book.id, id)).get();
    const before = stored();
    const series = (await call("/series")).body;

    await compare();

    expect(stored()).toEqual(before);
    expect((await call("/series")).body).toEqual(series);
  });

  it("offers what PATCH takes, cut to what a book holds", async () => {
    answers({ subtitle: "x".repeat(600), pageCount: 1_000_000 });
    const { compare, call, id } = await setup();

    const { theirs } = (await compare()).body;

    expect(theirs).not.toHaveProperty("pageCount");
    expect(theirs.subtitle).toHaveLength(500);
    expect((await call(`/books/${id}`, "PATCH", theirs)).status).toBe(200);
    expect((await compare()).body.theirs).not.toHaveProperty("subtitle");
  });

  it("does not count differences that nobody would call one", async () => {
    answers({ categories: [], language: "EN" });
    const { compare } = await setup({
      title: "Dune\u2019s Heir \u2013 Part Two",
      authors: candidate.authors,
      description: "Sand.\r\n\r\nMore sand.",
    });

    expect((await compare()).body).toMatchObject({ mine: {}, theirs: {} });
  });

  it("counts authors in another order", async () => {
    const { compare } = await setup({
      authors: [...candidate.authors].reverse(),
    });

    expect((await compare()).body.theirs.authors).toEqual(candidate.authors);
  });

  it("leaves out a page count below a logged page", async () => {
    const { compare, call, id } = await setup({ pageCount: 900 });
    await call(`/reading/books/${id}`, "PUT", {
      status: "reading",
      date: "2026-01-01",
    });
    const logged = await call(`/reading/books/${id}/progress`, "POST", {
      page: 890,
      date: "2026-01-02",
    });
    expect(logged.status).toBeLessThan(300);

    expect((await compare()).body.theirs).not.toHaveProperty("pageCount");
  });

  it("leaves out a genre that the household does not have", async () => {
    const { compare, call, genreId } = await setup();
    await call(`/genres/${genreId}`, "DELETE");

    expect((await compare()).body.theirs).not.toHaveProperty("genreId");
  });

  it("is 404 for a book without an ISBN, or one that no catalogue knows", async () => {
    const without = await setup({ isbns: [] });
    const notFound = {
      status: 404,
      body: { error: { code: "metadata_not_found" } },
    };
    expect(await without.compare()).toMatchObject(notFound);

    answers("not_found");
    expect(await (await setup()).compare()).toMatchObject(notFound);
  });

  it("is 502 when no catalogue can be reached", async () => {
    answers("unavailable");
    const { compare } = await setup();

    expect(await compare()).toMatchObject({
      status: 502,
      body: { error: { code: "metadata_unavailable" } },
    });
  });

  it("is 404 for a book that is not there", async () => {
    const { call } = await setup();

    expect((await call("/books/nope/compare", "POST")).status).toBe(404);
  });
});
