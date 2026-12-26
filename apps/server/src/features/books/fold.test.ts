import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { book } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { withFolded } from "./fold.ts";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return { status: res.status, body: await res.json() };
  };
  const addBook = async (input: Record<string, unknown>) => {
    const res = await call("/books", "POST", { copy: {}, ...input });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body as { id: string };
  };
  const titles = async (query: Record<string, string>) =>
    (await call(`/books?${new URLSearchParams(query)}`)).body.items.map(
      (b: { title: string }) => b.title,
    );
  /** Every title, fetched one page of one book at a time. */
  const walk = async (sort: string) => {
    const seen: string[] = [];
    let cursor = "";
    do {
      const query = new URLSearchParams({ sort, limit: "1" });
      if (cursor) query.set("cursor", cursor);
      const { body } = await call(`/books?${query}`);
      seen.push(...body.items.map((b: { title: string }) => b.title));
      cursor = body.nextCursor ?? "";
    } while (cursor);
    return seen;
  };
  const stored = (id: string) =>
    app.db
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
      .where(eq(book.id, id))
      .get();
  return { ...app, call, addBook, titles, walk, stored };
}

describe("search with folded text", () => {
  async function library() {
    const app = await setup();
    for (const [title, author] of [
      ["Germinal", "Émile Zola"],
      ["Le Suicide", "Emile Durkheim"],
      ["Die Brücke", "Hans Müller"],
      ["Feldwege", "Anna Muller"],
      ["The Report", "Robert Mueller"],
      ["Walzer", "Johann Strauß"],
      ["Polkas", "Eduard Strauss"],
    ]) {
      await app.addBook({ title, authors: [author] });
    }
    await app.addBook({
      title: "Dune",
      authors: ["Frank Herbert"],
      isbns: ["9780441013593"],
    });
    return app;
  }

  it("finds accented text by a plain query and plain text by an accented one", async () => {
    const { titles } = await library();
    const search = (q: string) => titles({ q, sort: "title" });
    for (const q of ["emile", "ÉMILE", "Émile", "émile"]) {
      expect(await search(q), q).toEqual(["Germinal", "Le Suicide"]);
    }
    for (const q of ["muller", "Müller", "MÜLLER"]) {
      expect(await search(q), q).toEqual(["Die Brücke", "Feldwege"]);
    }
    for (const q of ["strauss", "Strauß", "STRAUẞ"]) {
      expect(await search(q), q).toEqual(["Polkas", "Walzer"]);
    }
    expect(await search("brucke")).toEqual(["Die Brücke"]);
    expect(await search("DÜNE")).toEqual(["Dune"]);
  });

  it("folds to the base letter, not to a two-letter spelling", async () => {
    const { titles } = await library();
    expect(await titles({ q: "mueller" })).toEqual(["The Report"]);
    expect(await titles({ q: "Müller", sort: "title" })).not.toContain(
      "The Report",
    );
  });

  it("does not match across title and author", async () => {
    const { titles } = await library();
    expect(await titles({ q: "dune frank" })).toEqual([]);
    expect(await titles({ q: "frank herbert" })).toEqual(["Dune"]);
  });

  it("finds a book by its narrator, also after an edit without the field", async () => {
    const { call, addBook, titles } = await setup();
    const { id } = await addBook({
      title: "Momo",
      narrators: ["Ürsula Vöce"],
    });
    await call(`/books/${id}`, "PATCH", { title: "Momo!" });
    expect(await titles({ q: "ursula voce" })).toEqual(["Momo!"]);
    expect((await call(`/books/${id}`)).body.narrators).toEqual([
      "Ürsula Vöce",
    ]);
  });

  it("still finds a book by its ISBN", async () => {
    const { titles } = await library();
    expect(await titles({ q: "978-0-441-01359-3" })).toEqual(["Dune"]);
    expect(await titles({ q: "0441013597" })).toEqual(["Dune"]);
  });

  it("matches nothing for a query that folds to nothing", async () => {
    const { titles } = await library();
    expect(await titles({ q: "́" })).toEqual([]);
    expect(await titles({ q: "́̈" })).toEqual([]);
  });
});

describe("sorting by folded text", () => {
  it("sorts titles with umlauts, accents and lower case among their letters", async () => {
    const { addBook, titles, walk } = await setup();
    for (const title of [
      "Zebra",
      "Österreich",
      "Apfelbaum",
      "émigré",
      "Äpfel im Herbst",
      "Oz",
      "Echo",
      "Apfel",
    ]) {
      await addBook({ title });
    }
    const order = [
      "Apfel",
      "Äpfel im Herbst",
      "Apfelbaum",
      "Echo",
      "émigré",
      "Österreich",
      "Oz",
      "Zebra",
    ];
    expect(await titles({ sort: "title" })).toEqual(order);
    expect(await walk("title")).toEqual(order);
  });

  it("sorts authors the same way, then by title, with authorless books last", async () => {
    const { addBook, call, titles, walk } = await setup();
    for (const [title, author] of [
      ["Untitled", undefined],
      ["Nana", "Émile Zola"],
      ["Zug", "Hans Müller"],
      ["Musterbuch", "Karl Muster"],
      ["Fjorde", "Søren Ålund"],
      ["Äste", "Hans Müller"],
      ["Sand", "jan zabel"],
      ["Berge", "anna Berg"],
    ]) {
      await addBook({ title, authors: author ? [author] : [] });
    }
    const corrected = await addBook({ title: "Wellen", authors: ["Ann Wave"] });
    await call(`/books/${corrected.id}`, "PATCH", { sortAs: "Öhlund, Ann" });
    const order = [
      "Fjorde",
      "Berge",
      "Äste",
      "Zug",
      "Musterbuch",
      "Wellen",
      "Sand",
      "Nana",
      "Untitled",
    ];
    expect(await titles({ sort: "author" })).toEqual(order);
    expect(await walk("author")).toEqual(order);
    const shown = await call(`/books/${corrected.id}`);
    expect(shown.body.sortAs).toBe("Öhlund, Ann");
  });
});

describe("stored folded columns", () => {
  it("follow every edit of title, authors and sort name", async () => {
    const { call, addBook, stored } = await setup();
    const { id } = await addBook({ title: "Ägypten", authors: ["Émile Zola"] });
    expect(stored(id)).toEqual({
      title: "Ägypten",
      authors: ["Émile Zola"],
      narrators: [],
      sortAs: "Zola, Émile",
      foldedTitle: "agypten",
      foldedSortKey: "zola, emile",
      foldedSearchText: "agypten\nemile zola",
    });

    const inStep = () => {
      const row = stored(id);
      if (!row) throw new Error("book gone");
      expect(row).toEqual(withFolded(row));
    };
    for (const edit of [
      { title: "Österreich" },
      { authors: ["Johann Strauß", "Søren Ålund"] },
      { sortAs: "Łukasz, Đurić" },
      { pageCount: 120 },
      { title: "Fjord", authors: ["Ærø Æbelø"], sortAs: "" },
    ]) {
      const res = await call(`/books/${id}`, "PATCH", edit);
      expect(res.status, JSON.stringify(edit)).toBe(200);
      inStep();
    }
    expect(stored(id)).toMatchObject({
      sortAs: "Æbelø, Ærø",
      foldedSortKey: "aebelo, aero",
    });
  });
});
