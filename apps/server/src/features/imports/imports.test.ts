import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { maxReviewNote } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { book, copy, reading } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";
import { saveCover } from "../books/covers.ts";
import { parseReadingCsv } from "./parse.ts";
import {
  type ApplyResult,
  importCoversStored,
  type ReadingImportPreview,
  type ReadingImportRow,
} from "./service.ts";

const goodreadsHeader =
  "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies";

const storygraphHeader =
  "Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Character- or Plot-Driven?,Strong Character Development?,Loveable Characters?,Diverse Characters?,Flawed Characters?,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?";

const localEnv = {
  OPEN_LIBRARY_URL: "http://127.0.0.1:1",
  OPEN_LIBRARY_COVERS_URL: "http://127.0.0.1:1",
  GOOGLE_BOOKS_URL: "http://127.0.0.1:1",
  DNB_SRU_URL: "http://127.0.0.1:1",
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function setup(env: Record<string, string> = localEnv) {
  const clock = testClock(Date.parse("2026-12-01T10:00:00Z"));
  const app = createTestApp(env, { clock });
  const adminToken = await app.setupAdmin();

  const call = async (
    path: string,
    method = "GET",
    body?: unknown,
    token = adminToken,
  ) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
    };
  };

  return { ...app, clock, adminToken, call };
}

describe("CSV parsing (Goodreads & StoryGraph)", () => {
  it("parses a Goodreads CSV with umlauts, quoted commas, Excel ISBN cells and reviews", () => {
    const longReview = "x".repeat(maxReviewNote + 50);
    const csv = [
      `\uFEFF${goodreadsHeader}`,
      `1,"Der Zauberberg, Band 1",Thomas Mann,"Mann, Thomas","Katja Mann",="3596294339",="9783596294336",5,4.12,Fischer,Paperback,1008,1991,1924,2024/03/15,2024/01/02,,,read,"Großartig!<br/>Sehr dicht.",,,,1,0`,
      `2,"Dune",Frank Herbert,"Herbert, Frank",,="0441013597",="",0,4.25,Ace,Paperback,688,1990,1965,,2024/05/01,,,currently-reading,"ignored for reading",,,,0,0`,
      `3,"Über das Meer",Émile Zola,"Zola, Émile",,="",="",4,3.80,Suhrkamp,Hardcover,320,2020,1885,,2024/06/01,,,to-read,"${longReview}",,,,0,0`,
      `4,"Finished Long Review",Jane Austen,"Austen, Jane",,="",="",3,4.00,,Paperback,250,2010,1813,2023/11/05,2023/10/01,,,read,"${longReview}",,,,1,0`,
    ].join("\r\n");

    const parsed = parseReadingCsv(csv);
    expect(parsed.source).toBe("goodreads");
    expect(parsed.rows).toHaveLength(4);

    expect(parsed.rows[0]).toMatchObject({
      line: 1,
      title: "Der Zauberberg, Band 1",
      authors: ["Thomas Mann", "Katja Mann"],
      isbns: ["9783596294336"],
      pageCount: 1008,
      publishedYear: 1991,
      status: "read",
      startedOn: null,
      endedOn: "2024-03-15",
      rating: 5,
      note: "Großartig!\nSehr dicht.",
    });

    expect(parsed.rows[1]).toMatchObject({
      title: "Dune",
      isbns: ["9780441013593"],
      status: "reading",
      rating: null,
      note: null,
    });

    expect(parsed.rows[2]).toMatchObject({
      title: "Über das Meer",
      authors: ["Émile Zola"],
      isbns: [],
      status: "want",
      rating: null,
      note: null,
    });

    expect(parsed.rows[3]).toMatchObject({
      status: "read",
      rating: 3,
      endedOn: "2023-11-05",
    });
    expect(parsed.rows[3]?.note).toHaveLength(maxReviewNote);
  });

  it("parses a StoryGraph CSV with quarter-star ratings, did-not-finish, and date ranges", () => {
    const csv = [
      storygraphHeader,
      `"Die Vermessung der Welt","Daniel Kehlmann",,9783498035280,paperback,read,2024/01/01,2024/02/10,2024/01/15-2024/02/10,1,,,,,,,,4.75,"Wunderbar, klug und witzig.",,,,No`,
      `"The Dispossessed","Ursula K. Le Guin",,not-an-isbn-uid,digital,did-not-finish,2024/03/01,2024/03/20,2024/03/05-2024/03/20,0,,,,,,,,2.25,"Stopped midway.",,,,No`,
      `"Piranesi","Susanna Clarke",,9781635575637,hardcover,currently-reading,2024/05/01,,2024/05/02-,0,,,,,,,,0.0,,,,,Yes`,
      `"Project Hail Mary","Andy Weir",,9780593135204,audio,to-read,2024/06/01,,,0,,,,,,,,0,,,,,No`,
    ].join("\n");

    const parsed = parseReadingCsv(csv);
    expect(parsed.source).toBe("storygraph");
    expect(parsed.rows).toHaveLength(4);

    expect(parsed.rows[0]).toMatchObject({
      title: "Die Vermessung der Welt",
      authors: ["Daniel Kehlmann"],
      isbns: ["9783498035280"],
      status: "read",
      startedOn: "2024-01-15",
      endedOn: "2024-02-10",
      rating: 5,
      note: "Wunderbar, klug und witzig.",
    });

    expect(parsed.rows[1]).toMatchObject({
      title: "The Dispossessed",
      isbns: [],
      status: "abandoned",
      startedOn: "2024-03-05",
      endedOn: "2024-03-20",
      rating: 2,
      note: "Stopped midway.",
    });

    expect(parsed.rows[2]).toMatchObject({
      title: "Piranesi",
      status: "reading",
      startedOn: "2024-05-02",
      endedOn: null,
      rating: null,
    });

    expect(parsed.rows[3]).toMatchObject({
      title: "Project Hail Mary",
      status: "want",
      startedOn: null,
      endedOn: null,
      rating: null,
    });
  });

  it("counts rows without a title and lists cells it could not read", () => {
    const csv = [
      goodreadsHeader,
      `1,"Dune",Frank Herbert,,,="",="",abc,4,,,many,,,31/02/2024,,,,read,"",,,,1,0`,
      `2,"",Nobody,,,="",="",0,4,,,10,,,2024/01/01,,,,read,"",,,,1,0`,
      `3,"Piranesi",Susanna Clarke,,,="",="",0,4,,,0,,,,,,,to-read,"",,,,0,0`,
      ",,,,,,,,,,,,,,,,,,,,,,,",
    ].join("\n");
    const parsed = parseReadingCsv(csv);
    expect(parsed.skippedLines).toEqual([2]);
    expect(parsed.rows.map((row) => row.unreadable)).toEqual([
      ["dates", "pages", "rating"],
      [],
    ]);

    const storygraph = parseReadingCsv(
      [
        storygraphHeader,
        `Dune,Frank Herbert,,,,read,,,sometime,,,,,,,,,3.5x,,,,`,
      ].join("\n"),
    );
    expect(storygraph.rows[0]?.unreadable).toEqual(["dates", "rating"]);
  });

  it("is not held up by an ISBN cell with a long run of quotes", {
    timeout: 1000,
  }, () => {
    const cell = `9780441013593${"'".repeat(100_000)}x`;
    const csv = `${goodreadsHeader}\n1,Dune,Frank Herbert,,,,${cell}`;
    expect(parseReadingCsv(csv).rows[0]?.isbns).toEqual([]);
  });

  it("cuts titles and authors to what a book takes", () => {
    const authors = Array.from({ length: 30 }, (_, i) => `Author ${i}`);
    const { rows } = parseReadingCsv(
      `Title,Authors,Read Status\n${"T".repeat(1000)},"${"A".repeat(300)},${authors.join(",")}",read`,
    );
    expect(rows[0]?.title).toHaveLength(500);
    expect(rows[0]?.authors).toHaveLength(20);
    expect(rows[0]?.authors[0]).toHaveLength(200);
  });

  it("rejects an unrecognised CSV with unsupported_import_format", () => {
    expect(() => parseReadingCsv("ColA,ColB\n1,2")).toThrowError(
      /not a recognised/i,
    );
  });
});

describe("POST /api/v1/imports/reading & apply", () => {
  it("rejects an unrecognised CSV with 400 unsupported_import_format", async () => {
    const { call } = await setup();
    const res = await call("/imports/reading", "POST", {
      csv: "Name,Email\nAlice,alice@example.com",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("unsupported_import_format");
  });

  it("previews without writing and matches existing books by ISBN or folded title + author", async () => {
    const { db, call } = await setup();

    // Seed two existing books in the household library.
    const existingByIsbn = (
      await call("/books", "POST", {
        title: "Dune (Collector's Edition)",
        authors: ["Frank Herbert"],
        isbns: ["9780441013593"],
        wantToRead: true,
      })
    ).body as { id: string };

    const existingByTitle = (
      await call("/books", "POST", {
        title: "Über das Meer!",
        authors: ["Émile Zola"],
        wantToRead: true,
      })
    ).body as { id: string };

    const csv = [
      goodreadsHeader,
      `1,"Dune",Frank Herbert,"Herbert, Frank",,="0441013597",="9780441013593",5,4.25,,Paperback,688,1990,1965,2024/01/20,2024/01/01,,,read,"Classic",,,,1,0`,
      `2,"Uber das Meer",Emile Zola,"Zola, Emile",,="",="",4,3.80,,Paperback,300,2000,1885,2024/02/10,2024/02/01,,,read,"Moving",,,,1,0`,
      `3,"Brand New Book",New Author,"Author, New",,="",="",3,3.50,,Paperback,200,2021,2021,2024/03/01,2024/02/20,,,read,"Nice",,,,1,0`,
    ].join("\n");

    const previewRes = await call("/imports/reading", "POST", { csv });
    expect(previewRes.status).toBe(201);
    const preview = previewRes.body as ReadingImportPreview;
    expect(preview.source).toBe("goodreads");
    expect(preview.rows).toHaveLength(3);
    expect(preview.pendingLookups).toBe(1);

    // Row 0 matched by ISBN
    expect(preview.rows[0]?.match).toMatchObject({
      bookId: existingByIsbn.id,
      reason: "isbn",
      alreadyImported: false,
    });
    expect(preview.rows[0]?.lookupState).toBe("skipped");

    // Row 1 matched by folded title + first author (umlauts & punctuation ignored)
    expect(preview.rows[1]?.match).toMatchObject({
      bookId: existingByTitle.id,
      reason: "title_author",
      alreadyImported: false,
    });
    expect(preview.rows[1]?.lookupState).toBe("skipped");

    // Row 2 has no match yet -> pending catalogue lookup
    expect(preview.rows[2]?.match).toBeNull();
    expect(preview.rows[2]?.lookupState).toBe("pending");

    // Preview must not have written any new books or readings!
    expect(db.select().from(book).all()).toHaveLength(2);
    expect(db.select().from(reading).all()).toHaveLength(2);
  });

  it("applies matched and new books without copies, is idempotent, and isolates members", async () => {
    const { db, call, signIn } = await setup();

    // Create a second member.
    await call("/users", "POST", {
      name: "Mara",
      email: "mara@example.com",
      password: "password123",
    });
    const { token: maraToken } = await signIn(
      "mara@example.com",
      "password123",
    );
    if (!maraToken) throw new Error("Mara sign-in failed");

    // Admin has an existing book with a reading entry.
    const existing = (
      await call("/books", "POST", {
        title: "Dune",
        authors: ["Frank Herbert"],
        isbns: ["9780441013593"],
        wantToRead: true,
      })
    ).body as { id: string };
    const adminReadingsBefore = db
      .select()
      .from(reading)
      .where(eq(reading.bookId, existing.id))
      .all();
    expect(adminReadingsBefore).toHaveLength(1);

    // Mara imports a Goodreads CSV containing Dune + a brand new book.
    const csv = [
      goodreadsHeader,
      `1,"Dune",Frank Herbert,"Herbert, Frank",,="",="9780441013593",5,4.25,,Paperback,688,1990,1965,2024/04/10,2024/04/01,,,read,"Loved it",,,,1,0`,
      `2,"The Left Hand of Darkness",Ursula K. Le Guin,"Le Guin, Ursula K.",,="",="",4,4.09,,Paperback,304,1969,1969,2024/05/12,2024/05/01,,,read,"Thoughtful",,,,1,0`,
    ].join("\n");

    const previewRes = await call(
      "/imports/reading",
      "POST",
      { csv },
      maraToken,
    );
    expect(previewRes.status).toBe(201);
    const preview = previewRes.body as ReadingImportPreview;

    // Admin cannot read Mara's import preview.
    const adminRead = await call(`/imports/reading/${preview.id}`, "GET");
    expect(adminRead.status).toBe(404);

    // Mara applies the import.
    const applyRes = await call(
      `/imports/reading/${preview.id}/apply`,
      "POST",
      {
        rows: [
          { index: 0, action: "match", bookId: existing.id },
          { index: 1, action: "create" },
        ],
      },
      maraToken,
    );
    expect(applyRes.status).toBe(200);
    expect(applyRes.body as ApplyResult).toEqual({
      createdBooks: 1,
      createdReadings: 2,
      skipped: 0,
    });

    // No copies were created!
    expect(db.select().from(copy).all()).toHaveLength(0);

    // Admin's reading of Dune is completely untouched.
    const adminReading = await call(`/reading/books/${existing.id}`, "GET");
    expect(adminReading.body.current.status).toBe("want");
    expect(adminReading.body.earlier).toHaveLength(0);

    // Mara's reading of Dune is "read" with rating 5 and note.
    const maraReading = await call(
      `/reading/books/${existing.id}`,
      "GET",
      undefined,
      maraToken,
    );
    expect(maraReading.body.current).toMatchObject({
      status: "read",
      endedOn: "2024-04-10",
      rating: 5,
      note: "Loved it",
    });

    // Re-importing the exact same CSV is idempotent (all rows skipped).
    const secondPreviewRes = await call(
      "/imports/reading",
      "POST",
      { csv },
      maraToken,
    );
    const secondPreview = secondPreviewRes.body as ReadingImportPreview;
    expect(secondPreview.rows[0]?.match?.alreadyImported).toBe(true);
    expect(secondPreview.rows[1]?.match?.alreadyImported).toBe(true);

    const secondApply = await call(
      `/imports/reading/${secondPreview.id}/apply`,
      "POST",
      {
        rows: secondPreview.rows.map((r: ReadingImportRow) => ({
          index: r.index,
          action: r.match ? "match" : "create",
          bookId: r.match?.bookId,
        })),
      },
      maraToken,
    );
    expect(secondApply.status).toBe(200);
    expect(secondApply.body as ApplyResult).toEqual({
      createdBooks: 0,
      createdReadings: 0,
      skipped: 2,
    });
  });

  it("applies a preview once and matches rows without an ISBN against the library", async () => {
    const { db, call } = await setup();
    const csv = [
      goodreadsHeader,
      `1,"The Left Hand of Darkness",Ursula K. Le Guin,"Le Guin, Ursula K.",,="",="",4,4.09,,Paperback,304,1969,1969,2024/05/12,2024/05/01,,,read,"Thoughtful",,,,1,0`,
    ].join("\n");
    const create = { rows: [{ index: 0, action: "create" }] };

    const preview = (await call("/imports/reading", "POST", { csv }))
      .body as ReadingImportPreview;
    const first = await call(
      `/imports/reading/${preview.id}/apply`,
      "POST",
      create,
    );
    expect(first.status).toBe(200);
    expect(first.body as ApplyResult).toEqual({
      createdBooks: 1,
      createdReadings: 1,
      skipped: 0,
    });

    // The same session cannot be applied again.
    const again = await call(
      `/imports/reading/${preview.id}/apply`,
      "POST",
      create,
    );
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe("not_found");
    expect(db.select().from(book).all()).toHaveLength(1);
    expect(db.select().from(reading).all()).toHaveLength(1);

    // A second session from the same CSV creates no book for the row.
    const secondPreview = (await call("/imports/reading", "POST", { csv }))
      .body as ReadingImportPreview;
    const second = await call(
      `/imports/reading/${secondPreview.id}/apply`,
      "POST",
      create,
    );
    expect(second.status).toBe(200);
    expect(second.body as ApplyResult).toEqual({
      createdBooks: 0,
      createdReadings: 0,
      skipped: 1,
    });
    expect(db.select().from(book).all()).toHaveLength(1);
    expect(db.select().from(reading).all()).toHaveLength(1);
  });

  it("joins no row to a book whose title is only the same without brackets", async () => {
    const { db, call } = await setup();
    await call("/books", "POST", {
      title: "One Piece",
      authors: ["Eiichiro Oda"],
      copy: {},
    });
    const csv = [
      goodreadsHeader,
      `1,"One Piece (Band 2)",Eiichiro Oda,"Oda, Eiichiro",,="",="",4,4.09,,Paperback,200,1998,1998,2024/05/12,2024/05/01,,,read,,,,,1,0`,
    ].join("\n");
    const preview = (await call("/imports/reading", "POST", { csv }))
      .body as ReadingImportPreview;
    expect(preview.rows).toMatchObject([{ match: null }]);
    const applied = await call(`/imports/reading/${preview.id}/apply`, "POST", {
      rows: [{ index: 0, action: "create" }],
    });
    expect(applied.body as ApplyResult).toMatchObject({ createdBooks: 1 });
    expect(db.select().from(book).all()).toHaveLength(2);
  });

  it("supports batched, resumable catalogue lookups and reports 502 metadata_unavailable", async () => {
    const { call } = await setup();

    const csv = [
      storygraphHeader,
      `"Piranesi","Susanna Clarke",,9781635575637,hardcover,read,2024/01/01,2024/01/15,2024/01/05-2024/01/15,1,,,,,,,,5.0,"Magical",,,,No`,
      `"Unknown Book","Nobody",,9780000000002,paperback,want,2024/02/01,,,0,,,,,,,,0,,,,,No`,
    ].join("\n");

    const previewRes = await call("/imports/reading", "POST", { csv });
    const preview = previewRes.body as ReadingImportPreview;
    expect(preview.pendingLookups).toBe(2);

    // Stub fetch: Open Library returns Piranesi for 9781635575637, empty for DNB / others.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | string) => {
        const url = String(input);
        if (url.includes("/api/books")) {
          return Response.json(
            url.includes("9781635575637")
              ? {
                  "ISBN:9781635575637": {
                    title: "Piranesi",
                    authors: [{ name: "Susanna Clarke" }],
                    number_of_pages: 272,
                    publish_date: "2020",
                  },
                }
              : {},
          );
        }
        if (url.includes("operation=searchRetrieve")) {
          return new Response(
            `<searchRetrieveResponse><records/></searchRetrieveResponse>`,
            { status: 200, headers: { "content-type": "application/xml" } },
          );
        }
        if (url.includes("/search.json")) {
          return new Response(JSON.stringify({ docs: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response("Not Found", { status: 404 });
      }),
    );

    // Look up batch of 1 row.
    const batch1 = await call(`/imports/reading/${preview.id}/lookup`, "POST", {
      limit: 1,
    });
    expect(batch1.status).toBe(200);
    expect(batch1.body.updatedRows).toHaveLength(1);
    expect(batch1.body.updatedRows[0].lookupState).toBe("found");
    expect(batch1.body.updatedRows[0].candidate).toMatchObject({
      title: "Piranesi",
      pageCount: 272,
    });
    expect(batch1.body.pendingLookups).toBe(1);

    // Resuming via GET returns the persisted lookup result + 1 remaining pending row.
    const resumed = await call(`/imports/reading/${preview.id}`, "GET");
    expect(resumed.status).toBe(200);
    expect(resumed.body.pendingLookups).toBe(1);
    expect(resumed.body.rows[0].lookupState).toBe("found");
    expect(resumed.body.rows[1].lookupState).toBe("pending");

    // Simulate all catalogues failing -> 502 metadata_unavailable.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("network down");
      }),
    );
    const failed = await call(`/imports/reading/${preview.id}/lookup`, "POST", {
      limit: 1,
    });
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe("metadata_unavailable");
  });
});

describe("a long import", () => {
  const csvOf = (titles: string[]) =>
    `Title,Authors,Read Status\n${titles.map((title) => `${title},Mara,read`).join("\n")}`;
  const createAll = (rows: { index: number }[]) => ({
    rows: rows.map(({ index }) => ({ index, action: "create" })),
  });

  it("lets other requests have their turn", async () => {
    const { call } = await setup();
    const csv = csvOf(Array.from({ length: 2000 }, (_, i) => `Book ${i}`));
    let turns = 0;
    const timer = setInterval(() => {
      turns += 1;
    });
    const { body } = await call("/imports/reading", "POST", { csv });
    turns = 0;
    const applied = await call(
      `/imports/reading/${body.id}/apply`,
      "POST",
      createAll(body.rows),
    );
    clearInterval(timer);

    expect(applied.body.createdBooks).toBe(2000);
    expect(turns).toBeGreaterThan(2);
  });

  it("can be applied again when it failed midway", async () => {
    const { db, call } = await setup();
    const other = await call("/books", "POST", {
      title: "Other",
      authors: ["Ben"],
      copy: {},
    });
    const { body } = await call("/imports/reading", "POST", {
      csv: csvOf(Array.from({ length: 101 }, (_, i) => `Book ${i}`)),
    });
    // Every look at the time finds the part's time used up: one row per part.
    let time = 0;
    vi.spyOn(performance, "now").mockImplementation(() => {
      time += 1000;
      return time;
    });
    const countBooks = () => db.select().from(book).all().length;

    const failing = call(`/imports/reading/${body.id}/apply`, "POST", {
      rows: [
        ...createAll(body.rows).rows.slice(0, 100),
        { index: 100, action: "match", bookId: other.body.id },
      ],
    });
    while (countBooks() < 2) await new Promise((done) => setTimeout(done));
    db.delete(copy).run();
    db.delete(book).where(eq(book.id, other.body.id)).run();
    expect((await failing).status).toBe(404);
    expect(countBooks()).toBe(100);

    const again = await call(
      `/imports/reading/${body.id}/apply`,
      "POST",
      createAll(body.rows),
    );
    expect(again.body).toEqual({
      createdBooks: 1,
      createdReadings: 1,
      skipped: 100,
    });
  });

  it("keeps the rows that stay open, under their numbers", async () => {
    const { db, call } = await setup();
    const { body } = await call("/imports/reading", "POST", {
      csv: csvOf(["First", "Second", "Third"]),
    });
    const apply = (rows: unknown[], keep?: number[]) =>
      call(`/imports/reading/${body.id}/apply`, "POST", { rows, keep });
    const first = [
      { index: 0, action: "create" },
      { index: 1, action: "skip" },
      { index: 2, action: "skip" },
    ];

    expect((await apply(first, [2])).status).toBe(200);
    const left = await call(`/imports/reading/${body.id}`);
    expect(left.body.rows).toMatchObject([{ index: 2, title: "Third" }]);

    // Sent again, or from a tab that still shows every row.
    expect((await apply(first, [2])).status).toBe(400);
    expect((await apply([], [0])).status).toBe(400);
    expect(db.select().from(reading).all()).toHaveLength(1);

    const rest = await apply([{ index: 2, action: "create" }]);
    expect(rest.body.createdReadings).toBe(1);
    expect((await call(`/imports/reading/${body.id}`)).status).toBe(404);
  });

  it("keeps no preview when no row stays open", async () => {
    const { call } = await setup();
    const { body } = await call("/imports/reading", "POST", {
      csv: csvOf(["First"]),
    });
    await call(`/imports/reading/${body.id}/apply`, "POST", {
      ...createAll(body.rows),
      keep: [],
    });
    expect((await call(`/imports/reading/${body.id}`)).status).toBe(404);
  });

  it("is not undone by a lookup that ends after it", async () => {
    const { call } = await setup();
    const { body } = await call("/imports/reading", "POST", {
      csv: csvOf(["First", "Second"]),
    });
    const asked = Promise.withResolvers<void>();
    const answer = Promise.withResolvers<void>();
    vi.stubGlobal("fetch", async () => {
      asked.resolve();
      await answer.promise;
      return new Response("Not Found", { status: 404 });
    });
    const looking = call(`/imports/reading/${body.id}/lookup`, "POST", {});
    await asked.promise;
    await call(`/imports/reading/${body.id}/apply`, "POST", {
      ...createAll(body.rows.slice(0, 1)),
      keep: [1],
    });
    answer.resolve();
    await looking;
    const left = await call(`/imports/reading/${body.id}`);
    expect(left.body.rows).toMatchObject([{ index: 1 }]);
  });

  it("creates a book that the person says is a new one", async () => {
    const { db, call } = await setup();
    await call("/books", "POST", {
      title: "Dune",
      authors: ["Mara"],
      copy: {},
    });
    const { body } = await call("/imports/reading", "POST", {
      csv: csvOf(["Dune"]),
    });
    const applied = await call(`/imports/reading/${body.id}/apply`, "POST", {
      rows: [{ index: 0, action: "create", isNew: true }],
    });
    expect(applied.body.createdBooks).toBe(1);
    expect(db.select().from(book).all()).toHaveLength(2);
  });

  it("creates it once when a first try stopped half way", async () => {
    const { db, clock, paths, call } = await setup();
    await call("/books", "POST", {
      title: "Dune",
      authors: ["Mara"],
      copy: {},
    });
    const { body } = await call("/imports/reading", "POST", {
      csv: csvOf(["Dune"]),
    });
    const preview = join(paths.readingImportsDir, `${body.id}.json`);
    const before = readFileSync(preview);
    const apply = () =>
      call(`/imports/reading/${body.id}/apply`, "POST", {
        rows: [{ index: 0, action: "create", isNew: true }],
      });
    clock.advance(60_000);
    await apply();
    // The server stopped before it removed the preview.
    writeFileSync(preview, before);
    expect((await apply()).body).toMatchObject({
      createdBooks: 0,
      createdReadings: 0,
    });
    expect(db.select().from(book).all()).toHaveLength(2);
  });

  it("is applied once when it is sent twice", async () => {
    const { db, call } = await setup();
    const { body } = await call("/imports/reading", "POST", {
      csv: csvOf(["First", "Second"]),
    });
    const send = () =>
      call(`/imports/reading/${body.id}/apply`, "POST", createAll(body.rows));
    const answers = await Promise.all([send(), send()]);
    // Either of the two can be the first to arrive.
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 404]);
    expect(db.select().from(book).all()).toHaveLength(2);
  });
});

describe("the covers of an import", () => {
  const image = (background: string) =>
    sharp({ create: { width: 40, height: 60, channels: 3, background } })
      .png()
      .toBuffer();

  it("are stored after the answer, a few at a time", async () => {
    const { db, paths, call } = await setup();
    const isbns = [
      "9780000000019",
      "9780000000026",
      "9780000000033",
      "9780000000040",
      "9780000000057",
      "9780000000064",
      "9780000000071",
    ];
    const png = new Uint8Array(await image("#6e2f2a"));
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let running = 0;
    let most = 0;
    vi.stubGlobal("fetch", async (input: URL | string) => {
      const url = String(input);
      const isbn = new URL(url).searchParams
        .get("bibkeys")
        ?.replace("ISBN:", "");
      if (isbn) {
        const cover = { large: `http://127.0.0.1:1/b/id/${isbn}-L.jpg` };
        return Response.json({
          [`ISBN:${isbn}`]: { title: `Book ${isbn}`, cover },
        });
      }
      if (!url.includes("/b/id/")) return new Response(null, { status: 404 });
      running++;
      most = Math.max(most, running);
      await released;
      running--;
      return url.includes(isbns[0] as string)
        ? new Response(null, { status: 500 })
        : new Response(png, { headers: { "content-type": "image/png" } });
    });
    const csv = [
      goodreadsHeader,
      ...isbns.map(
        (isbn) =>
          `1,"Book ${isbn}",A B,"B, A",,="",="${isbn}",0,4,,Paperback,100,1990,1965,,2024/04/01,,,read,,,,,1,0`,
      ),
    ].join("\n");
    const preview = (await call("/imports/reading", "POST", { csv }))
      .body as ReadingImportPreview;
    await call(`/imports/reading/${preview.id}/lookup`, "POST", { limit: 25 });

    const applied = await call(`/imports/reading/${preview.id}/apply`, "POST", {
      rows: preview.rows.map(({ index }) => ({ index, action: "create" })),
    });

    expect(applied.status).toBe(200);
    expect(applied.body.createdBooks).toBe(7);
    const covers = () =>
      db
        .select({ title: book.title, coverPath: book.coverPath })
        .from(book)
        .orderBy(book.title)
        .all();
    expect(covers().map((row) => row.coverPath)).toEqual(isbns.map(() => null));

    // A cover someone chooses meanwhile is not replaced.
    const second = db
      .select({ id: book.id })
      .from(book)
      .where(eq(book.title, `Book ${isbns[1]}`))
      .get();
    const chosen = await saveCover(
      db,
      paths,
      second?.id ?? "",
      await image("#1f3d5a"),
    );
    release();
    await importCoversStored();

    expect(covers().map((row) => row.coverPath)).toEqual([
      null,
      chosen,
      ...isbns.slice(2).map(() => expect.stringMatching(/\.jpg$/)),
    ]);
    expect(most).toBe(4);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringMatching(/^Cover for .+ not stored/),
    );
  });
});

describe("imported history and the current status", () => {
  type State = {
    current: { status: string; endedOn: string | null } | null;
    earlier: { status: string; endedOn: string | null }[];
  };

  async function withDune() {
    const ctx = await setup();
    const created = await ctx.call("/books", "POST", {
      title: "Dune",
      authors: ["Frank Herbert"],
      isbns: ["9780441013593"],
      copy: {},
    });
    const dune = created.body as { id: string };
    const state = async () =>
      (await ctx.call(`/reading/books/${dune.id}`)).body as State;
    // Imports the finished dates, in the order of the file, as read rows.
    const importRead = async (dates: (string | null)[], shelf = "read") => {
      const csv = [
        goodreadsHeader,
        ...dates.map(
          (date) =>
            `1,"Dune",Frank Herbert,"Herbert, Frank",,="",="9780441013593",0,4.25,,Paperback,688,1990,1965,${date ?? ""},2024/04/01,,,${shelf},,,,,1,0`,
        ),
      ].join("\n");
      const preview = (await ctx.call("/imports/reading", "POST", { csv }))
        .body as ReadingImportPreview;
      const applied = await ctx.call(
        `/imports/reading/${preview.id}/apply`,
        "POST",
        {
          rows: preview.rows.map((r) => ({
            index: r.index,
            action: "match",
            bookId: dune.id,
          })),
        },
      );
      expect(applied.status).toBe(200);
      return applied.body as ApplyResult;
    };
    return { ...ctx, dune, state, importRead };
  }

  it("keeps a book that is being read reading when an older read row is imported", async () => {
    const { call, dune, state, importRead } = await withDune();
    await call(`/reading/books/${dune.id}`, "PUT", {
      status: "reading",
      date: "2026-11-20",
    });

    const result = await importRead(["2020/03/04"]);
    expect(result.createdReadings).toBe(1);

    const after = await state();
    expect(after.current).toMatchObject({ status: "reading" });
    expect(after.earlier).toEqual([
      expect.objectContaining({ status: "read", endedOn: "2020-03-04" }),
    ]);
  });

  it("keeps a wishlisted book wanted when a read row is imported", async () => {
    const { call, dune, state, importRead } = await withDune();
    await call(`/reading/books/${dune.id}`, "PUT", {
      status: "want",
      date: "2026-11-20",
    });
    await importRead(["2024/01/02"]);
    expect((await state()).current).toMatchObject({ status: "want" });
  });

  it("makes the later of two imported read rows the latest, whatever the file's order", async () => {
    for (const dates of [
      ["2019/05/01", "2021/06/02"],
      ["2021/06/02", "2019/05/01"],
    ]) {
      const { state, importRead } = await withDune();
      const result = await importRead(dates);
      expect(result.createdReadings).toBe(2);
      const after = await state();
      expect(after.current).toMatchObject({ endedOn: "2021-06-02" });
      expect(after.earlier).toEqual([
        expect.objectContaining({ endedOn: "2019-05-01" }),
      ]);
    }
  });

  it("puts imported rows in date order among existing finished reads", async () => {
    const { call, dune, state, importRead } = await withDune();
    await call(`/reading/books/${dune.id}/finish`, "POST", {
      date: "2023-02-01",
    });
    await importRead(["2025/01/01", "2021/01/01", "2022/01/01"]);

    const after = await state();
    expect(after.current).toMatchObject({ endedOn: "2025-01-01" });
    expect(after.earlier.map((r) => r.endedOn)).toEqual([
      "2023-02-01",
      "2022-01-01",
      "2021-01-01",
    ]);
  });

  it("puts a row without dates below the current row", async () => {
    const { call, dune, state, importRead } = await withDune();
    await call(`/reading/books/${dune.id}`, "PUT", {
      status: "reading",
      date: "2026-11-20",
    });
    const result = await importRead([null]);
    expect(result.createdReadings).toBe(1);
    const after = await state();
    expect(after.current).toMatchObject({ status: "reading" });
    expect(after.earlier).toHaveLength(1);
  });
});
