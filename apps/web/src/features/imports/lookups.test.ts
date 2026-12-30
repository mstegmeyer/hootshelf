import { describe, expect, it } from "vitest";
import {
  detailsOf,
  fetchEach,
  lookedUp,
  picked,
  withCover,
  withMatches,
} from "./lookups";

const files = {
  title: "The Legacy (Off-Campus Book 5)",
  authors: ["Kennedy, Elle"],
  isbns: ["9780000000002"],
  description: null,
  publishedYear: 2021,
  language: null,
  genreId: null as string | null,
  series: null,
};
const item = { book: files, coverUrl: "/cover-of-the-file" };
const found = {
  isbn13: "9781982187361" as string | null,
  title: "The Legacy",
  subtitle: "A Novel",
  authors: ["Elle Kennedy"],
  description: "Four stories.",
  pageCount: 400,
  publishedYear: 2020,
  language: "en" as string | null,
  genreId: "romance" as string | null,
  coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg" as string | null,
  coverPreviewUrl: "https://covers.openlibrary.org/b/id/1-L.jpg" as
    | string
    | null,
  sources: ["openlibrary"] as ("openlibrary" | "dnb")[],
  series: { name: "Off-Campus", position: 5 },
  matches: [],
};

describe("what a lookup gives a row", () => {
  it("has the genre of the ISBN's book, else the file's, as its other details", () => {
    const row: typeof item = { ...item, book: { ...files, genreId: "novel" } };
    const genreOf = (
      foundBy: "isbn" | "title_author",
      genreId: string | null,
      of = row,
    ) =>
      detailsOf(
        lookedUp(of, {
          doubtfulIsbns: [],
          foundBy,
          match: { ...found, genreId },
          candidates: [],
        }),
      )?.genreId;
    expect(genreOf("isbn", "romance")).toBe("romance");
    expect(genreOf("isbn", null)).toBe("novel");
    expect(genreOf("title_author", "romance")).toBe("novel");
    expect(genreOf("title_author", "romance", item)).toBe("romance");
    const full: typeof found = { ...found, genreId: null };
    expect(detailsOf(picked(row, found, full, []))?.genreId).toBe("romance");
  });

  it("is the catalogue's book when an ISBN led to it", () => {
    for (const foundBy of ["isbn", "printed_isbn"] as const) {
      expect(
        lookedUp(item, {
          doubtfulIsbns: [],
          foundBy,
          match: found,
          candidates: [],
        }),
      ).toEqual({
        state: "found",
        by: "isbn",
        details: expect.objectContaining({
          title: "The Legacy",
          subtitle: "A Novel",
          publishedYear: 2020,
          isbns: ["9780000000002", "9781982187361"],
          coverUrl: found.coverUrl,
        }),
        coverPreviewUrl: found.coverPreviewUrl,
        coverIsbn: found.isbn13,
        candidates: [],
      });
    }
  });

  it("is only what the file leaves out when title and author led to it", () => {
    const row = lookedUp(item, {
      doubtfulIsbns: [],
      foundBy: "title_author",
      match: found,
      candidates: [found],
    });
    expect(row).toEqual({
      state: "found",
      by: "title",
      details: {
        title: "The Legacy (Off-Campus Book 5)",
        subtitle: null,
        authors: ["Kennedy, Elle"],
        isbns: ["9780000000002"],
        description: "Four stories.",
        pageCount: 400,
        publishedYear: 2021,
        language: "en",
        genreId: "romance",
        seriesName: "Off-Campus",
        seriesPosition: 5,
        coverUrl: null,
        sources: ["openlibrary"],
      },
      coverPreviewUrl: null,
      coverIsbn: found.isbn13,
      candidates: [found],
    });
  });

  it("drops the file's ISBN that leads to another book, and names that book", () => {
    const doubtfulIsbns = [{ isbn: "9780000000002", title: "Mr. Fox" }];
    const answer = { doubtfulIsbns, match: found, candidates: [found] };
    expect(
      lookedUp(item, { ...answer, foundBy: "title_author" }),
    ).toMatchObject({ details: { isbns: [] }, otherBook: "Mr. Fox" });
    expect(lookedUp(item, { ...answer, foundBy: "isbn" })).toMatchObject({
      details: { isbns: [found.isbn13] },
    });
  });

  it("keeps such an ISBN while nothing better is found", () => {
    const row = lookedUp(item, {
      doubtfulIsbns: [{ isbn: "9780000000002", title: "Mr. Fox" }],
      foundBy: null,
      match: null,
      candidates: [found],
    });
    expect(row).toMatchObject({ state: "unsure", otherBook: "Mr. Fox" });
    expect(detailsOf(row)).not.toHaveProperty("isbns");
  });

  it("has the catalogue's cover when the file brings none", () => {
    expect(
      lookedUp(
        { ...item, coverUrl: null },
        {
          doubtfulIsbns: [],
          foundBy: "title_author",
          match: found,
          candidates: [found],
        },
      ),
    ).toMatchObject({
      details: { coverUrl: found.coverUrl },
      coverPreviewUrl: found.coverPreviewUrl,
    });
  });

  it("is a choice without a sure match, and nothing without results", () => {
    const answer = { doubtfulIsbns: [], foundBy: null, match: null };
    expect(lookedUp(item, { ...answer, candidates: [found] })).toMatchObject({
      state: "unsure",
      candidates: [found],
    });
    expect(lookedUp(item, { ...answer, candidates: [] })).toMatchObject({
      state: "failed",
      reason: "notFound",
    });
  });

  it("keeps the file's details, which spares the import a second lookup", () => {
    const answer = { doubtfulIsbns: [], foundBy: null, match: null };
    const details = {
      title: "The Legacy (Off-Campus Book 5)",
      subtitle: null,
      authors: ["Kennedy, Elle"],
      description: null,
      pageCount: null,
      publishedYear: 2021,
      language: null,
      genreId: null,
      coverUrl: null,
      sources: [],
    };
    for (const candidates of [[found], []]) {
      const row = lookedUp(item, { ...answer, candidates });
      expect(row).toMatchObject({ details });
      expect(detailsOf(row)).toEqual(details);
    }
    expect(detailsOf({ state: "failed", reason: "unavailable" })).toBeNull();
    expect(detailsOf({ state: "fetching" })).toBeNull();
  });
});

describe("the edition the user picks", () => {
  it("replaces the file's details, and its ISBN, which may be wrong", () => {
    expect(picked(item, found, null, [found])).toMatchObject({
      state: "found",
      by: "user",
      details: { title: "The Legacy", isbns: ["9781982187361"] },
      candidates: [found],
    });
  });

  it("keeps what only the search knew beside its lookup", () => {
    const full = {
      ...found,
      pageCount: 384,
      language: null,
      coverUrl: null,
      coverPreviewUrl: null,
    };
    expect(picked(item, found, full, [found])).toMatchObject({
      details: { pageCount: 384, language: "en", coverUrl: found.coverUrl },
      coverPreviewUrl: found.coverPreviewUrl,
    });
  });

  it("brings no ISBN when the catalogue gives none", () => {
    const row = picked(item, { ...found, isbn13: null }, null, []);
    expect(row).toMatchObject({ details: { isbns: [] } });
  });
});

describe("the cover the user chooses", () => {
  const url = "https://covers.openlibrary.org/b/id/2-L.jpg";
  const cover = { url, previewUrl: url };
  const byTitle = lookedUp(item, {
    doubtfulIsbns: [],
    foundBy: "title_author",
    match: found,
    candidates: [found],
  });

  it("goes with the import, until it is taken back", () => {
    const row = withCover(byTitle, cover);
    expect(row).toMatchObject({ cover });
    expect(detailsOf(row)).toEqual({ ...detailsOf(byTitle), coverUrl: url });
    const back = withCover(row, undefined);
    expect(detailsOf(back)).toEqual(detailsOf(byTitle));
  });

  it("is looked for by an edition of the book that Open Library has", () => {
    const german = {
      ...found,
      isbn13: "9783492285056",
      sources: ["dnb" as const],
    };
    const guide = { ...found, title: "The Legacy: Study Guide", isbn13: "1" };
    const answer = {
      doubtfulIsbns: [],
      foundBy: "title_author" as const,
      match: german,
    };
    expect(
      lookedUp(item, { ...answer, candidates: [german, guide, found] }),
    ).toMatchObject({ coverIsbn: found.isbn13 });
    expect(lookedUp(item, { ...answer, candidates: [german] })).toMatchObject({
      coverIsbn: german.isbn13,
    });
  });
});

describe("books of the library that a lookup finds", () => {
  const row = {
    book: { title: "One Piece" },
    files: [{ format: "epub" as const }],
    matches: [],
    proposal: "new" as const,
    bookId: null,
    problem: null,
  };
  const match = (id: string, ...formats: ("epub" | "pdf")[]) => ({
    book: { id, title: "One Piece" },
    reason: "title_author",
    files: formats.map((format) => ({ format })),
  });
  const lookup = (...matches: ReturnType<typeof match>[]) => ({
    title: "One Piece",
    matches,
  });

  it("are proposed to add the file to", () => {
    expect(
      withMatches(row, lookup(match("a", "pdf"), match("b")), ["epub"]),
    ).toMatchObject({
      matches: [{ book: { id: "a" } }, { book: { id: "b" } }],
      proposal: "attach",
      bookId: "a",
    });
  });

  it("are skipped when they have a file of the format", () => {
    expect(
      withMatches(row, lookup(match("a", "epub")), ["epub"]),
    ).toMatchObject({
      proposal: "skip",
      bookId: null,
      problem: { code: "format_exists" },
    });
  });

  it("are only listed when they may be another volume", () => {
    const volume = {
      ...lookup(match("a", "epub")),
      title: "One Piece (Band 2)",
    };
    expect(withMatches(row, volume, ["epub"])).toEqual({
      ...row,
      matches: volume.matches,
    });
  });

  it("are only listed when the file names a volume that the catalogue does not", () => {
    const volume = { ...row, book: { title: "One Piece (Band 2)" } };
    expect(withMatches(volume, lookup(match("a")), ["epub"])).toMatchObject({
      matches: [{ book: { id: "a" } }],
      proposal: "new",
      bookId: null,
    });
  });

  it("come before those that the file's title only offered", () => {
    const offered = {
      ...row,
      book: { title: "One Piece - Romance Dawn" },
      matches: [match("a"), match("b")],
    };
    const known = { ...match("a"), reason: "isbn" };
    expect(withMatches(offered, lookup(known), ["epub"])).toMatchObject({
      matches: [
        { book: { id: "a" }, reason: "isbn" },
        { book: { id: "b" }, reason: "title_author" },
      ],
      proposal: "attach",
      bookId: "a",
    });
  });

  it("leave a row alone that has them already", () => {
    const attached = {
      ...row,
      matches: [match("a")],
      proposal: "attach" as const,
      bookId: "a",
    };
    expect(withMatches(attached, lookup(match("a")), ["epub"])).toBe(attached);
    expect(withMatches(row, lookup(), ["epub"])).toBe(row);
  });
});

describe("fetching one after another", () => {
  it("gives up when no catalogue answers three times in a row", async () => {
    const answers = [false, false, true, false, false, false, true];
    const asked: number[] = [];
    await fetchEach(
      answers.map((_, i) => i),
      async (i) => {
        asked.push(i);
        return answers[i] ?? true;
      },
      () => false,
    );
    expect(asked).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("stops when told", async () => {
    const asked: string[] = [];
    await fetchEach(
      ["a", "b", "c"],
      async (key) => {
        asked.push(key);
        return true;
      },
      () => asked.length === 2,
    );
    expect(asked).toEqual(["a", "b"]);
  });
});
