import { createTestApp } from "@hootshelf/server/test";
import { describe, expect, test } from "vitest";
import {
  type BookDetail,
  getBook,
  type LibraryQuery,
  libraryChoices,
  libraryFacets,
  libraryShelves,
  librarySummary,
  listLanguages,
  listLibrary,
  suggestBooks,
} from "./library.ts";
import { applyPull } from "./pull.ts";
import { readOnce } from "./read-once.ts";
import { book, type LocalDb } from "./schema.ts";
import {
  type Api,
  addAudiobooks,
  addListeningCases,
  allPages,
  buildLibrary,
  foldedColumns,
  type Library,
  largeLibrary,
  localCopy,
  ok,
  pullInto,
} from "./test/fixture.ts";

async function setup() {
  const library = await buildLibrary(createTestApp());
  const db = localCopy();
  await pullInto(db, library.admin.api);
  return { ...library, db };
}

const fetchLibrary = (api: Api, query: LibraryQuery) =>
  allPages((cursor) =>
    ok(api.books.$get({ query: { ...query, cursor, limit: "4" } })),
  );

function queries({ locations, genres, series }: Library): LibraryQuery[] {
  const filters: LibraryQuery[] = [
    {},
    ...[
      "dune",
      "DUNE",
      "herbert",
      "van",
      "le guin",
      "émile",
      "emile",
      "ÉMILE",
      "e\u0301mile",
      "muller",
      "MÜLLER",
      "mueller",
      "strauss",
      "STRAUẞ",
      "apfel",
      "ÄPFEL",
      "Düne",
      "encyclopaedia",
      "ENCYCLOPÆDIA OF ŒUVRES",
      "soren alund",
      "Søren Ålund",
      "stanislaw duric",
      "Stanisław Đurić",
      "\u0301",
      "9780441013593",
      "978-0-441-01359-3",
      "0441013597",
      "0441",
      "%",
      "_",
      '"',
      "  ",
      "nothing like this",
      // Series names: "Ärger im Paradies", "Dune" and "Zebras".
      "arger im",
      "ÄRGER IM PARADIES",
      "a\u0308rger",
      "paradies",
      "empty",
      "zébras",
      // A title and a series name together match neither.
      "apfel paradies",
      "paradies apfel",
      "dune messiah dune",
      "thalbach",
      "ANNA THALBACH",
      "jurgen voge",
    ].map((q) => ({ q })),
    ...[...Object.values(locations), "unknown"].map((locationId) => ({
      locationId,
    })),
    { locationId: "none" },
    { availability: "shelf" },
    { availability: "lent" },
    { format: "print" },
    { format: "ebook" },
    ...(["want", "reading", "read", "abandoned", "none"] as const).map(
      (reading) => ({ reading }),
    ),
    ...[...Object.values(genres), "none"].map((genre) => ({ genre })),
    { q: "herbert", availability: "shelf", genre: genres.scienceFiction },
    ...[...Object.values(series), "unknown"].map((series) => ({ series })),
    { series: series.dune, availability: "lent" },
    ...["Anna Thalbach", "Jan Weiler", "Jürgen Vögé", "anna thalbach"].map(
      (narrator) => ({ narrator }),
    ),
    { narrator: "Anna Thalbach", format: "ebook" },
    { missing: "cover" },
    { missing: "isbn" },
  ];
  return filters.flatMap((filter) =>
    ([undefined, "added", "title", "author"] as const).map((sort) => ({
      ...filter,
      sort,
    })),
  );
}

const withoutMissing = (book: BookDetail) => ({
  ...book,
  files: book.files.map(({ missing: _, ...file }) => file),
});

describe("library parity", () => {
  test("the list equals GET /books for every filter, sort and user", async () => {
    const library = await setup();
    const { db, admin, member } = library;
    for (const user of [admin, member]) {
      for (const query of queries(library)) {
        const local = listLibrary(db, user.id, query);
        const remote = await fetchLibrary(user.api, query);
        expect(local, JSON.stringify(query)).toEqual(remote);
      }
    }
    const all = listLibrary(db, admin.id);
    expect(all.total).toBe(16);
    expect(all.items.map((b) => b.reading?.progress ?? null)).toContain(28);
  }, 20_000);

  test("the filter counts equal GET /books/facets for every filter and user", async () => {
    const library = await setup();
    const { db, admin, member } = library;
    for (const user of [admin, member]) {
      for (const { sort, ...query } of queries(library)) {
        if (sort) continue;
        expect(
          libraryFacets(db, user.id, query),
          JSON.stringify(query),
        ).toEqual(await ok(user.api.books.facets.$get({ query })));
      }
    }
  }, 20_000);

  test("the choices count the whole library, and its lent books too", async () => {
    const { db, admin } = await setup();
    const { availability, ...facets } = libraryChoices(db, admin.id);
    expect(facets).toEqual(libraryFacets(db, admin.id));
    const lent = listLibrary(db, admin.id, { availability: "lent" }).total;
    expect(lent).toBeGreaterThan(0);
    expect(availability).toEqual({
      any: listLibrary(db, admin.id).total,
      options: [{ value: "lent", count: lent }],
    });
  });

  test("the choices leave out the books that are about to go", async () => {
    const { db, admin } = await setup();
    const [lent, ...others] = listLibrary(db, admin.id, {
      availability: "lent",
    }).items;
    if (!lent) throw new Error("the fixture changed");
    const all = libraryChoices(db, admin.id);
    const left = libraryChoices(db, admin.id, [lent.id]);
    for (const key of Object.keys(all) as (keyof typeof all)[]) {
      expect(left[key].any, key).toBe(all[key].any - 1);
    }
    expect(left.availability.options).toEqual(
      others.length > 0 ? [{ value: "lent", count: others.length }] : [],
    );
  });

  test("the shelves equal GET /books/shelves for every filter, sort and user", async () => {
    const library = await setup();
    const { db, admin, member, books, locations } = library;
    const dune = await ok(
      admin.api.books[":id"].$get({ param: { id: books.dune } }),
    );
    const lent = await ok(
      admin.api.loans.lent.$get({ query: { copyId: dune.copies[0]?.id } }),
    );
    const loanId = lent.items[0]?.id ?? "";
    await ok(
      admin.api.loans[":id"].$patch({
        param: { id: loanId },
        json: { dueOn: "2026-12-01" },
      }),
    );
    await pullInto(db, admin.api);
    for (const user of [admin, member]) {
      for (const query of queries(library)) {
        expect(
          libraryShelves(db, user.id, query),
          JSON.stringify(query),
        ).toEqual(await ok(user.api.books.shelves.$get({ query })));
      }
    }

    const shelves = libraryShelves(db, admin.id);
    expect(shelves.books).toHaveLength(16);
    expect(shelves.files).toHaveLength(2);
    expect(shelves.copies.filter((c) => c.bookId === books.dune)).toMatchObject(
      [
        {
          locationId: locations.topBoard,
          lent: { loanId, name: "Lena", dueOn: "2026-12-01" },
        },
        { locationId: locations.study, lent: null },
      ],
    );
  }, 20_000);

  test("the languages equal GET /books/languages", async () => {
    const { db, admin, books } = await setup();
    const speak = (id: string, language: string) =>
      ok(admin.api.books[":id"].$patch({ param: { id }, json: { language } }));
    await speak(books.dune, "en");
    await speak(books.hobbit, "en");
    await speak(books.letters, "de");
    await pullInto(db, admin.api);
    const { items } = await ok(admin.api.books.languages.$get());
    expect(items).toEqual([
      { code: "de", bookCount: 1 },
      { code: "en", bookCount: 2 },
    ]);
    expect(listLanguages(db)).toEqual(items);
  });

  test("a series lists its books in the Library by number, those without one last", async () => {
    const { db, admin, series, books } = await setup();
    const ids = (query: LibraryQuery) =>
      listLibrary(db, admin.id, query).items.map((b) => b.id);
    expect(ids({ series: series.dune })).toEqual([
      books.dune,
      books.messiah,
      books.quiz,
    ]);
    expect(ids({ series: series.paradise })).toEqual([
      books.apfel,
      books.apples,
    ]);
    expect(ids({ series: series.empty })).toEqual([]);
    expect(ids({ series: series.dune, sort: "title" })).toEqual([
      books.quiz,
      books.dune,
      books.messiah,
    ]);
    // Under a series, "added" is sent rather than left out.
    const byDate = { series: series.dune, sort: "added" } as const;
    expect(ids(byDate)).toEqual([books.quiz, books.messiah, books.dune]);
    expect(listLibrary(db, admin.id, byDate)).toEqual(
      await fetchLibrary(admin.api, byDate),
    );
    expect(
      listLibrary(db, admin.id, { series: series.dune }).items[0]?.series,
    ).toEqual({ id: series.dune, name: "Dune", position: 1 });
  });

  test("books are filtered and counted by narrator", async () => {
    const { db, admin, books } = await setup();
    const found = listLibrary(db, admin.id, { narrator: "Anna Thalbach" });
    expect(found.items.map((b) => b.id).sort()).toEqual(
      [books.dune, books.momo].sort(),
    );
    expect(libraryFacets(db, admin.id).narrator.options).toEqual([
      { value: "Anna Thalbach", count: 2 },
      { value: "Jan Weiler", count: 1 },
      { value: "Jürgen Vögé", count: 1 },
    ]);
    expect(getBook(db, books.dune)?.narrators).toEqual([
      "Anna Thalbach",
      "Jan Weiler",
    ]);
  });

  test("the availability filter agrees with each book's availability", async () => {
    const { db, admin } = await setup();
    const all = listLibrary(db, admin.id).items;
    for (const availability of ["shelf", "lent"] as const) {
      const filtered = listLibrary(db, admin.id, { availability });
      expect(filtered.items.map((b) => b.id).sort()).toEqual(
        all
          .filter((b) => b.availability === availability)
          .map((b) => b.id)
          .sort(),
      );
    }
    const titles = (availability: "shelf" | "lent") =>
      listLibrary(db, admin.id, { availability }).items.map((b) => b.title);
    expect(titles("shelf")).toEqual(
      expect.arrayContaining(["Dune", "Ebook Only"]),
    );
    expect(titles("lent")).not.toContain("Dune");
  });

  test("the phone folds text as the server folded the copy's columns", async () => {
    const { db } = await setup();
    const rows = db.select().from(book).all();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(
        {
          foldedTitle: row.foldedTitle,
          foldedSortKey: row.foldedSortKey,
          foldedSearchText: row.foldedSearchText,
        },
        row.title,
      ).toEqual(
        foldedColumns(row.title, row.authors, row.sortAs, row.narrators ?? []),
      );
    }
  });

  test("searches and sorts with accents and case folded", async () => {
    const { db, admin } = await setup();
    const titles = (query: LibraryQuery) =>
      listLibrary(db, admin.id, query).items.map((b) => b.title);
    expect(titles({ q: "emile" })).toEqual(["Äpfel und Birnen"]);
    expect(titles({ q: "muller" })).toEqual(["Apfel"]);
    expect(titles({ q: "strauss" })).toEqual(["Zebra"]);
    expect(titles({ q: "mueller" })).toEqual([]);
    expect(titles({ q: "\u0301" })).toEqual([]);
    expect(titles({ q: "ARGER im paradies" }).sort()).toEqual([
      "Apfel",
      "Äpfel und Birnen",
    ]);
    expect(titles({ q: "apfel paradies" })).toEqual([]);
    const byTitle = titles({ sort: "title" });
    expect(byTitle.indexOf("Äpfel und Birnen")).toBe(
      byTitle.indexOf("Apfel") + 1,
    );
    expect(byTitle.at(-1)).toBe("Zebra");
    expect(titles({ sort: "author" })[0]).toBe("Encyclopædia of Œuvres");
  });

  test("suggestions equal GET /books/suggestions for typos, transpositions and non-matches", async () => {
    const { db, admin, member } = await setup();
    const suggestionQueries = [
      "hobit",
      "tolken",
      "frankenstien",
      "hobbti",
      "herbrt",
      "wizzard earthse",
      "borowed",
      "cryptonomicon",
      "dune",
      "frank",
      "paradies",
      "paradeis",
      "apfel paradies",
      "ZEBRAS",
      "zébras",
      "",
      "   ",
    ];
    for (const user of [admin, member]) {
      for (const q of suggestionQueries) {
        const local = suggestBooks(db, user.id, q);
        const remote = await ok(
          user.api.books.suggestions.$get({ query: { q } }),
        );
        expect(local, `${user.id}:${q}`).toEqual(remote);
      }
    }
    const titles = (q: string) =>
      suggestBooks(db, admin.id, q).items.map((b) => b.title);
    // Typo
    expect(titles("hobit")).toEqual(["The Hobbit"]);
    expect(titles("herbrt")).toEqual(["Dune", "dune messiah"]);
    // Transposition
    expect(titles("frankenstien")).toEqual(["Frankenstein"]);
    // No match, exact match, and unowned book
    expect(titles("cryptonomicon")).toEqual([]);
    expect(titles("dune")).toEqual([]);
    expect(titles("borowed")).toEqual([]);
  });

  test("the summary equals GET /books/summary", async () => {
    const { db, admin } = await setup();
    expect(librarySummary(db)).toEqual(
      await ok(admin.api.books.summary.$get()),
    );
    expect(librarySummary(db)).toEqual({
      books: 16,
      known: 18,
      locations: 3,
      lentOut: 2,
    });
  });

  test("a book equals GET /books/{id}, apart from whether files are missing", async () => {
    const { db, admin, member, books } = await setup();
    for (const user of [admin, member]) {
      for (const id of Object.values(books)) {
        const remote = await ok(user.api.books[":id"].$get({ param: { id } }));
        const local = getBook(db, id, user.id);
        if (!local) throw new Error(`${id} is not in the copy`);
        expect(withoutMissing(local), remote.title).toEqual(
          withoutMissing(remote),
        );
      }
    }
    expect(getBook(db, books.messiah, member.id)?.series).toMatchObject({
      name: "Dune",
      position: 2,
      books: [
        { id: books.wanted, position: 0, inLibrary: false, myStatus: "want" },
        { id: books.dune, position: 1, inLibrary: true, myStatus: "want" },
        { id: books.borrowed, position: 1.5, inLibrary: false },
        { id: books.messiah, position: 2, inLibrary: true, myStatus: null },
        { id: books.quiz, position: null, inLibrary: true },
      ],
    });
    // With and without a tone.
    expect(getBook(db, books.momo)?.coverUrl).toMatch(/cover\?v=.+&c=/);
    expect(getBook(db, books.messiah)?.coverUrl).toMatch(/cover\?v=[^&]+$/);
    expect(getBook(db, books.ebook)?.files).toHaveLength(1);

    const res = await admin.api.books[":id"].$get({
      param: { id: "unknown" },
    });
    expect(res.status).toBe(404);
    expect(getBook(db, "unknown")).toBeNull();
  });
});

describe("library parity with listening time", () => {
  test("items and books with a length equal the API's", async () => {
    const server = createTestApp();
    const library = await buildLibrary(server);
    const added = await addListeningCases(server, library);
    const db = localCopy();
    await pullInto(db, library.admin.api);
    const { admin } = library;

    expect(listLibrary(db, admin.id)).toEqual(
      await fetchLibrary(admin.api, {}),
    );
    const item = (id: string) =>
      listLibrary(db, admin.id).items.find((i) => i.id === id);
    expect(item(added.both)).toMatchObject({
      duration: 36_000_000,
      reading: { status: "reading", progress: 75 },
    });
    expect(item(added.orphan)?.reading?.progress).toBe(38);
    for (const id of Object.values(added)) {
      const remote = await ok(admin.api.books[":id"].$get({ param: { id } }));
      expect(withoutMissing(getBook(db, id) as BookDetail)).toEqual(
        withoutMissing(remote),
      );
    }
  });
});

describe("library parity with audiobooks", () => {
  test("the list, the formats and the books equal the API's", async () => {
    const server = createTestApp();
    const library = await buildLibrary(server);
    const added = await addAudiobooks(server, library);
    const db = localCopy();
    await pullInto(db, library.admin.api);
    const { admin } = library;

    for (const query of [
      {},
      { format: "audiobook" },
      { format: "ebook" },
      { format: "print" },
    ] as const) {
      expect(listLibrary(db, admin.id, query), JSON.stringify(query)).toEqual(
        await fetchLibrary(admin.api, query),
      );
    }
    const ids = (format: "audiobook" | "ebook") =>
      listLibrary(db, admin.id, { format })
        .items.map((i) => i.id)
        .filter((id) => Object.values(added).includes(id));
    expect(ids("audiobook").sort()).toEqual(Object.values(added).sort());
    expect(ids("ebook")).toEqual([added.withPdf]);
    for (const id of Object.values(added)) {
      const remote = await ok(admin.api.books[":id"].$get({ param: { id } }));
      expect(remote.files.some((f) => f.format === "audio")).toBe(true);
      expect(withoutMissing(getBook(db, id) as BookDetail)).toEqual(
        withoutMissing(remote),
      );
    }
  });
});

describe("library at the size of a real household", () => {
  function copyOfSize(size: number) {
    let statements = 0;
    const db = localCopy({ logger: { logQuery: () => statements++ } });
    applyPull(db, largeLibrary(size));
    return (query: (db: LocalDb) => unknown) => {
      statements = 0;
      const start = performance.now();
      query(db);
      return { statements, ms: performance.now() - start };
    };
  }

  test("a tap on a filter reads the list once for all that show it", () => {
    const small = copyOfSize(30);
    const large = copyOfSize(5000);
    const shown = readOnce(listLibrary);
    const taps: LibraryQuery[] = [
      { format: "print" },
      { format: "print", reading: "none" },
      { format: "ebook", reading: "none" },
      { availability: "lent" },
      { genre: "genre-3" },
      {},
    ];
    for (const query of taps) {
      const list = (db: LocalDb) => shown(db, "user-1", query);
      const first = large(list);
      expect(first.statements).toBe(small(list).statements);
      large(list);
      expect(large(list).statements).toBe(0);
      expect(first.ms).toBeLessThan(250);
    }
    expect(large((db) => libraryChoices(db, "user-1")).statements).toBe(
      small((db) => libraryChoices(db, "user-1")).statements,
    );
  });

  test("answers with a fixed number of statements, quickly", () => {
    const small = copyOfSize(30);
    const large = copyOfSize(3000);
    const queries = [
      (db: LocalDb) => listLibrary(db, "user-1"),
      (db: LocalDb) =>
        listLibrary(db, "user-2", { q: "story 1", sort: "author" }),
      (db: LocalDb) => listLibrary(db, "user-1", { reading: "none" }),
      (db: LocalDb) => listLibrary(db, "user-1", { series: "series-3" }),
      (db: LocalDb) => libraryShelves(db, "user-1"),
      (db: LocalDb) => suggestBooks(db, "user-1", "stry"),
      (db: LocalDb) => librarySummary(db),
      (db: LocalDb) => getBook(db, "book-3", "user-1"),
    ];
    for (const query of queries) {
      const many = large(query);
      expect(many.statements).toBe(small(query).statements);
      expect(many.ms).toBeLessThan(250);
    }
  });
});
