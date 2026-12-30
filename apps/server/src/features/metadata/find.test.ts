import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalogues } from "../../config.ts";
import { findDetails } from "./find.ts";
import { recordedResponse } from "./fixtures/recorded.ts";

const catalogues = loadCatalogues({ GOOGLE_BOOKS_API_KEY: "test-key" });

/** Der Vorleser, as a file without an ISBN describes it. */
const vorleser = {
  isbns: [],
  printedIsbns: [],
  title: "Der Vorleser (German Edition)",
  authors: ["Schlink, Bernhard"],
  language: "de",
};

const answer = (url: URL) => {
  const { status, body, contentType } = recordedResponse(url);
  return new Response(body, {
    status,
    headers: { "content-type": contentType },
  });
};
const searches = () =>
  vi
    .mocked(fetch)
    .mock.calls.map(([url]) => new URL(String(url)))
    .filter((url) => url.pathname.endsWith("/search.json"))
    .map((url) => url.searchParams.get("q"));

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL) => answer(new URL(url))),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the details of a book from its file", () => {
  it("come from its ISBN, without a search", async () => {
    const found = await findDetails(catalogues, {
      ...vorleser,
      title: "Whatever the file says",
      isbns: ["9783257229530"],
    });
    expect(found).toMatchObject({
      foundBy: "isbn",
      match: { isbn13: "9783257229530", title: "Der Vorleser" },
      candidates: [],
    });
    expect(searches()).toEqual([]);
  });

  it("come from the printed ISBN whose title fits, not from another book's", async () => {
    const found = await findDetails(catalogues, {
      ...vorleser,
      printedIsbns: ["9780140328721", "9783257229530"],
    });
    expect(found).toMatchObject({
      foundBy: "printed_isbn",
      match: { isbn13: "9783257229530", title: "Der Vorleser" },
      candidates: [],
    });
  });

  it("come from a search when the file's ISBN leads to another book", async () => {
    const found = await findDetails(catalogues, {
      ...vorleser,
      isbns: ["9780140328721"],
    });
    if (found === "unavailable") throw new Error("unavailable");
    expect(found).toMatchObject({
      foundBy: "title_author",
      match: { title: "Der Vorleser" },
      doubtfulIsbns: [{ isbn: "9780140328721", title: "Fantastic Mr. Fox" }],
    });
    // It may be the right one after all, so the user can still choose it.
    expect(found.candidates.at(-1)).toMatchObject({ isbn13: "9780140328721" });
  });

  it("leave the other book to choose when the search is not sure either", async () => {
    const found = await findDetails(catalogues, {
      ...vorleser,
      authors: ["Someone Else"],
      isbns: ["9780140328721"],
    });
    if (found === "unavailable") throw new Error("unavailable");
    expect(found).toMatchObject({ foundBy: null, match: null });
    expect(found.candidates.at(-1)).toMatchObject({ isbn13: "9780140328721" });
  });

  it("come from the ISBN that fits among several", async () => {
    expect(
      await findDetails(catalogues, {
        ...vorleser,
        isbns: ["9780140328721", "9783257229530"],
      }),
    ).toMatchObject({
      foundBy: "isbn",
      match: { isbn13: "9783257229530" },
      doubtfulIsbns: [{ isbn: "9780140328721" }],
    });
    expect(searches()).toEqual([]);
  });

  it("come from a search when no ISBN leads to the book", async () => {
    const found = await findDetails(catalogues, {
      ...vorleser,
      isbns: ["9780000000002"],
      printedIsbns: ["9780140328721"],
    });
    if (found === "unavailable") throw new Error("unavailable");
    expect(searches()).toEqual(["Der Vorleser Schlink Bernhard"]);
    expect(found.foundBy).toBe("title_author");
    // The lookup of the edition found adds what a search leaves out.
    expect(found.match).toMatchObject({
      title: "Der Vorleser",
      language: "de",
      pageCount: null,
      description: expect.stringContaining("Ein Junge"),
    });
    expect(found.candidates.length).toBeGreaterThan(3);
  });

  it("take the edition in the book's language first", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (!url.pathname.endsWith("/search.json")) return answer(url);
      const work = (language: string, isbn: string) => ({
        title: "Siddhartha",
        author_name: ["Hermann Hesse"],
        editions: {
          docs: [{ title: "Siddhartha", language: [language], isbn: [isbn] }],
        },
      });
      return Response.json({
        docs: [work("eng", "9780553208849"), work("ger", "9783518366820")],
      });
    });
    const siddhartha = {
      ...vorleser,
      title: "Siddhartha",
      authors: ["Hermann Hesse"],
    };
    for (const [language, isbn13] of [
      ["de", "9783518366820"],
      ["en", "9780553208849"],
      ["fr", "9780553208849"],
    ] as const) {
      expect(
        await findDetails(catalogues, { ...siddhartha, language }),
      ).toMatchObject({ match: { isbn13 } });
    }
  });

  it("name a catalogue once when several of its editions add to them", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (!url.pathname.endsWith("/search.json")) return answer(url);
      const dracula = { title: "Dracula", author_name: ["Bram Stoker"] };
      return Response.json({
        docs: [dracula, { ...dracula, first_publish_year: 1897 }],
      });
    });
    const found = await findDetails(catalogues, {
      ...vorleser,
      title: "Dracula",
      authors: ["Bram Stoker"],
    });
    expect(found).toMatchObject({
      match: { publishedYear: 1897, sources: ["openlibrary"] },
    });
  });

  it("are for the user to choose when no result is sure", async () => {
    const found = await findDetails(catalogues, {
      ...vorleser,
      authors: ["Someone Else"],
    });
    if (found === "unavailable") throw new Error("unavailable");
    expect(found).toMatchObject({ foundBy: null, match: null });
    expect(found.candidates.length).toBeGreaterThan(3);
  });

  it("are searched by title alone when the author leads nowhere", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = new URL(String(input));
      const query = url.searchParams.get("q") ?? url.searchParams.get("query");
      return query?.includes("Unknown")
        ? url.pathname.endsWith("/sru/dnb")
          ? new Response(
              "<searchRetrieveResponse><records/></searchRetrieveResponse>",
            )
          : Response.json({})
        : answer(url);
    });
    const found = await findDetails(catalogues, {
      ...vorleser,
      authors: ["Unknown"],
    });
    if (found === "unavailable") throw new Error("unavailable");
    expect(searches()).toEqual(["Der Vorleser Unknown", "Der Vorleser"]);
    expect(found.match).toBeNull();
    expect(found.candidates.length).toBeGreaterThan(3);
  });

  it("are not guessed while the catalogues cannot say whether they know the ISBN", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("fetch failed"));
    expect(
      await findDetails(catalogues, {
        ...vorleser,
        printedIsbns: ["9783257229530"],
      }),
    ).toBe("unavailable");
    expect(searches()).toEqual([]);
  }, 15_000);
});
