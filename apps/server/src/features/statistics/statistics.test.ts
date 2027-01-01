import type { ReadFormat } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bookFile, reading, readingProgress, user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { clientToday } from "../../test/dates.ts";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
    };
  };
  await call("/users", "POST", {
    name: "Ben",
    email: "ben@example.com",
    password: "password123",
  });
  const ids = Object.fromEntries(
    app.db
      .select({ id: user.id, name: user.name })
      .from(user)
      .all()
      .map((u) => [u.name, u.id]),
  );
  const mara = ids.Admin ?? "";
  const ben = ids.Ben ?? "";
  const addBook = async (
    pageCount: number | null,
    owned = true,
    duration: number | null = null,
  ) => {
    const input = { title: "Book", pageCount, duration };
    if (!owned) return bareBook(app.db, input);
    const res = await call("/books", "POST", { ...input, copy: {} });
    return res.body.id as string;
  };
  /** A read-through with its progress entries as [date, page or { time }] pairs. */
  const readThrough = (
    userId: string,
    bookId: string,
    status: "reading" | "read" | "abandoned",
    endedOn: string | null,
    entries: [
      string,
      number | { time: number } | { page: number; automatic: boolean },
    ][] = [],
    rating: number | null = null,
    format: ReadFormat | null = null,
  ) => {
    const row = app.db
      .insert(reading)
      .values({ userId, bookId, status, endedOn, rating, format })
      .returning()
      .get();
    for (const [date, reached] of entries) {
      app.db
        .insert(readingProgress)
        .values({
          readingId: row.id,
          date,
          ...(typeof reached === "number" ? { page: reached } : reached),
        })
        .run();
    }
    return row.id;
  };
  const stats = async (year: number, userId?: string, today = clientToday()) =>
    (
      await call(
        `/statistics?year=${year}&today=${today}${userId ? `&userId=${userId}` : ""}`,
      )
    ).body;
  return { app, call, mara, ben, addBook, readThrough, stats };
}

describe("pages read", () => {
  it("counts the increase of each progress entry in its month", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    const dune = await addBook(600);
    readThrough(mara, dune, "read", "2025-03-02", [
      ["2025-01-30", 100],
      ["2025-02-10", 250],
      ["2025-02-10", 220],
      ["2025-03-02", 600],
    ]);
    // A second read-through starts again from page 0.
    readThrough(mara, dune, "reading", null, [["2025-03-20", 40]]);

    const result = await stats(2025, mara);
    expect(result.pagesPerMonth.slice(0, 4)).toEqual([100, 150, 390, 0]);
    expect(result.pagesRead).toBe(640);
    expect(result.pagesPerDay).toBe(Math.round(640 / 365));
    expect(result.booksPerMonth.slice(0, 4)).toEqual([0, 0, 1, 0]);
  });

  it("counts per day up to the client's today", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    readThrough(mara, await addBook(600), "reading", null, [
      ["2025-01-05", 100],
    ]);

    // The 10th of January is the 10th day; a year after it has had them all.
    expect((await stats(2025, mara, "2025-01-10")).pagesPerDay).toBe(10);
    expect((await stats(2025, mara, "2026-01-01")).pagesPerDay).toBe(
      Math.round(100 / 365),
    );
    expect((await stats(2025, mara, "2024-12-31")).pagesPerDay).toBe(0);
  });

  it("counts a dated read without entries on its finish date", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    readThrough(mara, await addBook(300), "read", "2024-06-15");
    readThrough(mara, await addBook(null), "read", "2024-07-01");
    readThrough(mara, await addBook(200), "read", null);
    readThrough(mara, await addBook(150), "abandoned", "2024-08-01", [
      ["2024-07-20", 50],
    ]);

    const result = await stats(2024, mara);
    expect(result.pagesPerMonth[5]).toBe(300);
    expect(result.pagesPerMonth[6]).toBe(50);
    expect(result.pagesRead).toBe(350);
    expect(result.booksFinished).toBe(2);
    expect(result.pagesPerDay).toBe(1);
  });
});

describe("statistics", () => {
  it("separates undated reads and sums the years", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    const book = await addBook(100);
    readThrough(mara, book, "read", "2023-05-01");
    readThrough(mara, book, "read", "2025-05-01");
    readThrough(mara, await addBook(100), "read", "2025-09-09");
    readThrough(mara, await addBook(100), "read", null);

    const result = await stats(2025, mara);
    expect(result).toMatchObject({
      year: 2025,
      booksFinished: 2,
      booksPerYear: [
        { year: 2023, books: 1 },
        { year: 2025, books: 2 },
      ],
      undated: 1,
      allTime: 4,
      years: [2023, 2025],
    });
  });

  it("counts a book twice for the household when two people read it", async () => {
    const { mara, ben, addBook, readThrough, stats } = await setup();
    const owned = await addBook(200);
    const outside = await addBook(100, false);
    readThrough(mara, owned, "read", "2025-02-01");
    readThrough(ben, owned, "read", "2025-04-01");
    readThrough(ben, outside, "read", "2025-04-20");

    expect(await stats(2025, mara)).toMatchObject({
      booksFinished: 1,
      pagesRead: 200,
      notInLibrary: 0,
    });
    expect(await stats(2025, ben)).toMatchObject({
      booksFinished: 2,
      pagesRead: 300,
      notInLibrary: 1,
    });
    const household = await stats(2025);
    expect(household).toMatchObject({
      booksFinished: 3,
      pagesRead: 500,
      notInLibrary: 1,
      allTime: 3,
    });
    expect(household.booksPerMonth.slice(0, 4)).toEqual([0, 1, 0, 2]);
  });

  it("averages the ratings of the year's finished books that have one", async () => {
    const { mara, ben, addBook, readThrough, stats } = await setup();
    const book = await addBook(100);
    readThrough(mara, book, "read", "2025-02-01", [], 5);
    readThrough(mara, book, "read", "2025-03-01", [], 4);
    readThrough(mara, book, "read", "2025-04-01");
    readThrough(mara, book, "read", "2024-04-01", [], 1);
    readThrough(mara, book, "abandoned", "2025-05-01", [], 1);
    readThrough(ben, book, "read", "2025-06-01", [], 4);

    expect((await stats(2025, mara)).averageRating).toBe(4.5);
    expect((await stats(2025)).averageRating).toBe(4.3);
    expect((await stats(2024, ben)).averageRating).toBeNull();
  });

  it("counts a book owned as an e-book file as in the library", async () => {
    const { app, mara, addBook, readThrough, stats } = await setup();
    const ebook = await addBook(100, false);
    app.db
      .insert(bookFile)
      .values({
        bookId: ebook,
        format: "epub",
        path: "Book.epub",
        size: 1,
        sha256: "a",
        uploadSha256: "a",
      })
      .run();
    readThrough(mara, ebook, "read", "2025-03-01");

    expect(await stats(2025, mara)).toMatchObject({
      booksFinished: 1,
      notInLibrary: 0,
    });
  });

  it("counts a read without entries as time when the audiobook is the book's only form", async () => {
    const { app, mara, addBook, readThrough, stats } = await setup();
    const addAudio = (bookId: string) =>
      app.db
        .insert(bookFile)
        .values({
          bookId,
          format: "audio",
          path: `Audio ${bookId}`,
          size: 1,
          sha256: bookId,
          uploadSha256: bookId,
        })
        .run();
    const heard = await addBook(300, false, 3_600_000);
    addAudio(heard);
    readThrough(mara, heard, "read", "2025-03-01");
    const both = await addBook(200, true, 3_600_000);
    addAudio(both);
    readThrough(mara, both, "read", "2025-03-02");

    const result = await stats(2025, mara);
    expect(result.timePerMonth[2]).toBe(3_600_000);
    expect(result.pagesPerMonth[2]).toBe(200);
  });

  it("breaks the year's finished books down by genre", async () => {
    const { call, mara, ben, readThrough, stats } = await setup();
    const genres: { id: string; key: string }[] = (await call("/genres")).body
      .items;
    const genreId = (key: string) => genres.find((g) => g.key === key)?.id;
    const addBook = async (key?: string) =>
      (
        await call("/books", "POST", {
          title: "Book",
          genreId: key ? genreId(key) : undefined,
          copy: {},
        })
      ).body.id as string;
    const crime = await addBook("crime");
    const cookbook = await addBook("cookbook");
    const none = await addBook();
    readThrough(mara, crime, "read", "2025-01-01");
    readThrough(ben, crime, "read", "2025-02-01");
    readThrough(mara, none, "read", "2025-03-01");
    readThrough(mara, none, "read", "2025-04-01");
    readThrough(mara, none, "read", "2025-05-01");
    readThrough(mara, cookbook, "read", "2025-06-01");
    readThrough(mara, cookbook, "read", "2024-06-01");
    readThrough(mara, cookbook, "reading", null);

    const breakdown = (result: {
      byGenre: { genre: { key: string } | null; books: number }[];
    }) => result.byGenre.map((g) => [g.genre?.key ?? null, g.books]);
    expect(breakdown(await stats(2025))).toEqual([
      ["crime", 2],
      ["cookbook", 1],
      [null, 3],
    ]);
    expect(breakdown(await stats(2025, ben))).toEqual([["crime", 1]]);
    expect(breakdown(await stats(2023))).toEqual([]);
  });

  it("orders genres finished equally often by genre id", async () => {
    const { call, mara, readThrough, stats } = await setup();
    const genres: { id: string }[] = (await call("/genres")).body.items;
    const tied = genres.slice(0, 2).map((g) => g.id);
    for (const genreId of [...tied].reverse()) {
      const book = (
        await call("/books", "POST", { title: "Book", genreId, copy: {} })
      ).body.id as string;
      readThrough(mara, book, "read", "2025-01-01");
    }

    const result = await stats(2025, mara);
    expect(
      result.byGenre.map((g: { genre: { id: string } }) => g.genre.id),
    ).toEqual([...tied].sort());
  });

  it("lists the members and rejects an unknown user", async () => {
    const { call } = await setup();
    expect((await call("/statistics/members")).body).toEqual({
      items: [
        { id: expect.any(String), name: "Admin" },
        { id: expect.any(String), name: "Ben" },
      ],
    });
    expect(
      (await call("/statistics?year=2025&today=2025-06-01&userId=nobody"))
        .status,
    ).toBe(404);
  });
});

describe("time listened", () => {
  const hours = (n: number) => n * 3_600_000;

  it("counts each entry's stretch in its own unit", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    const book = await addBook(400, true, hours(10));
    readThrough(mara, book, "reading", null, [
      ["2026-03-01", 120],
      ["2026-03-02", { time: hours(6) }],
      ["2026-04-03", 300],
    ]);

    const result = await stats(2026, mara);
    expect(result.pagesPerMonth.slice(2, 4)).toEqual([120, 60]);
    expect(result.timePerMonth.slice(2, 4)).toEqual([hours(3), 0]);
    expect(result.pagesRead).toBe(180);
    expect(result.timeListened).toBe(hours(3));
  });

  it("counts an entry without a share nothing and skips it as the previous entry", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    const book = await addBook(400);
    readThrough(mara, book, "reading", null, [
      ["2026-03-01", 100],
      ["2026-03-02", { time: 5_000 }],
      ["2026-03-03", 150],
    ]);

    const result = await stats(2026, mara);
    expect(result.pagesRead).toBe(150);
    expect(result.timeListened).toBe(0);
  });

  it("counts a dated listen without entries on its finish date", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    readThrough(
      mara,
      await addBook(null, true, hours(10)),
      "read",
      "2026-05-09",
    );
    readThrough(
      mara,
      await addBook(300, true, hours(10)),
      "read",
      "2026-06-09",
    );

    const result = await stats(2026, mara);
    expect(result.timePerMonth[4]).toBe(hours(10));
    expect(result.pagesPerMonth[5]).toBe(300);
    expect(result.timePerMonth[5]).toBe(0);
  });

  it("counts a finished audiobook without entries as time, never as pages", async () => {
    const { call, mara, addBook, readThrough, stats } = await setup();
    const heard = (bookId: string, endedOn: string) =>
      readThrough(mara, bookId, "read", endedOn, [], null, "audiobook");
    // A paper copy at home says nothing about how it was read.
    const withLength = await addBook(300, true, hours(10));
    heard(withLength, "2026-01-09");
    heard(await addBook(300), "2026-02-09");
    // Entries still count in their own unit.
    readThrough(
      mara,
      await addBook(400, true, hours(10)),
      "read",
      "2026-03-09",
      [
        ["2026-03-01", 100],
        ["2026-03-09", { time: hours(10) }],
      ],
      null,
      "audiobook",
    );

    const result = await stats(2026, mara);
    expect(result.booksFinished).toBe(3);
    expect(result.timePerMonth.slice(0, 3)).toEqual([hours(10), 0, hours(7.5)]);
    expect(result.pagesPerMonth.slice(0, 3)).toEqual([0, 0, 100]);
    expect(
      result.listened.map((read: { book: { id: string } }) => read.book.id),
    ).toContain(withLength);
    const behind = async (unit: string) =>
      (await call(`/statistics/read?year=2026&month=1&unit=${unit}`)).body
        .items;
    expect(await behind("pages")).toEqual([]);
    expect(await behind("time")).toMatchObject([{ amount: hours(10) }]);
  });

  it("counts a finished audiobook as time although finishing stored its last page", async () => {
    const { call, mara, addBook, readThrough, stats } = await setup();
    const finishHeard = async (bookId: string, date: string) => {
      const book = `/reading/books/${bookId}`;
      await call(`${book}/finish`, "POST", { date });
      await call(`${book}/review`, "PUT", { format: "audiobook" });
    };
    await finishHeard(await addBook(300, true, hours(10)), "2026-01-09");
    await finishHeard(await addBook(300), "2026-02-09");
    // What was logged on the way is what was read.
    readThrough(
      mara,
      await addBook(400, true, hours(10)),
      "read",
      "2026-03-09",
      [
        ["2026-03-01", 100],
        ["2026-03-09", 400],
      ],
      null,
      "audiobook",
    );

    // What was heard stays on the day it was heard.
    readThrough(
      mara,
      await addBook(300, true, hours(8)),
      "read",
      "2026-05-01",
      [["2026-04-30", { time: hours(8) }]],
      null,
      "audiobook",
    );

    const result = await stats(2026, mara);
    expect(result.booksFinished).toBe(4);
    expect(result.timePerMonth.slice(0, 5)).toEqual([
      hours(10),
      0,
      0,
      hours(8),
      0,
    ]);
    expect(result.pagesPerMonth.slice(0, 5)).toEqual([0, 0, 400, 0, 0]);
  });

  it("lists a year that only has listening", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    readThrough(mara, await addBook(null, true, hours(10)), "reading", null, [
      ["2022-02-01", { time: hours(1) }],
    ]);
    expect((await stats(2022, mara)).years).toEqual([2022]);
  });

  it("handles years below 1000 without producing NaN", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    readThrough(mara, await addBook(365), "read", "0026-06-01");
    const result = await stats(26, mara, "2026-12-31");
    expect(result.booksFinished).toBe(1);
    expect(result.pagesRead).toBe(365);
    expect(result.pagesPerDay).toBe(1);
    expect(Number.isNaN(result.pagesPerDay)).toBe(false);
  });

  it("counts a finished book whose progress entries have no share", async () => {
    const { mara, addBook, readThrough, stats } = await setup();
    // Book has duration but no pageCount; a page entry has share === null.
    const bookId = await addBook(null, true, hours(5));
    readThrough(mara, bookId, "read", "2026-04-10", [["2026-04-05", 50]]);
    const result = await stats(2026, mara);
    expect(result.timePerMonth[3]).toBe(hours(5));
  });
});

describe("the books listened to", () => {
  const minutes = (n: number) => n * 60_000;
  type Listened = {
    readingId: string;
    user: { id: string };
    time: number;
  };

  it("have the time of their year alone, with whose read-through it is", async () => {
    const { app, mara, readThrough, stats, call } = await setup();
    const { body: book } = await call("/books", "POST", {
      title: "Dune",
      authors: ["Frank Herbert"],
      narrators: ["Simon Vance"],
      duration: minutes(1200),
      copy: {},
    });
    const id = readThrough(mara, book.id, "reading", null, [
      ["2025-12-30", { time: minutes(30) }],
      ["2026-01-02", { time: minutes(120) }],
    ]);
    app.db
      .update(reading)
      .set({ startedOn: "2025-12-28" })
      .where(eq(reading.id, id))
      .run();

    expect((await stats(2026, mara)).listened).toEqual([
      {
        readingId: id,
        user: { id: mara, name: "Admin" },
        book: {
          id: book.id,
          title: "Dune",
          authors: ["Frank Herbert"],
          narrators: ["Simon Vance"],
          duration: minutes(1200),
          thumbnailUrl: null,
        },
        status: "reading",
        startedOn: "2025-12-28",
        endedOn: null,
        time: minutes(90),
      },
    ]);
    expect((await stats(2025, mara)).listened).toMatchObject([
      { readingId: id, time: minutes(30) },
    ]);
    expect((await stats(2024, mara)).listened).toEqual([]);
  });

  it("are those of the person asked for, or everyone's, and add up to `timeListened`", async () => {
    const { mara, ben, addBook, readThrough, stats } = await setup();
    const audio = await addBook(null, true, minutes(600));
    const both = await addBook(300, true, minutes(600));
    const finished = readThrough(mara, audio, "read", "2026-05-09");
    const again = readThrough(mara, audio, "abandoned", "2026-07-01", [
      ["2026-06-20", { time: minutes(45) }],
    ]);
    const mixed = readThrough(mara, both, "read", "2026-03-04", [
      ["2026-03-01", 30],
      ["2026-03-02", { time: minutes(300) }],
      ["2026-03-04", 300],
    ]);
    readThrough(mara, both, "read", "2026-08-01");
    readThrough(mara, await addBook(200), "read", "2026-08-02", [
      ["2026-08-02", 200],
    ]);
    readThrough(mara, audio, "read", null);
    readThrough(ben, both, "reading", null, [
      ["2026-02-01", { time: 0 }],
      ["2026-02-02", 100],
    ]);
    const bens = readThrough(ben, audio, "reading", null, [
      ["2025-12-31", { time: minutes(10) }],
      ["2026-01-01", { time: minutes(400) }],
    ]);

    const times = async (userId?: string) => {
      const { listened, timeListened } = await stats(2026, userId);
      expect(
        listened.reduce((sum: number, { time }: Listened) => sum + time, 0),
      ).toBe(timeListened);
      return listened.map(({ readingId, user, time }: Listened) => [
        readingId,
        user.id,
        time,
      ]);
    };
    expect(await times(mara)).toEqual([
      [finished, mara, minutes(600)],
      [mixed, mara, minutes(240)],
      [again, mara, minutes(45)],
    ]);
    expect(await times(ben)).toEqual([[bens, ben, minutes(390)]]);
    expect(await times()).toEqual([
      [finished, mara, minutes(600)],
      [bens, ben, minutes(390)],
      [mixed, mara, minutes(240)],
      [again, mara, minutes(45)],
    ]);
  });
});

describe("books finished in a month", () => {
  it("lists exactly the reads behind each bar, for a user and the household", async () => {
    const { mara, ben, addBook, readThrough, stats, call } = await setup();
    const shared = await addBook(200);
    readThrough(mara, shared, "read", "2025-02-01");
    readThrough(ben, shared, "read", "2025-02-14");
    readThrough(ben, await addBook(100, false), "read", "2025-04-20");
    readThrough(ben, await addBook(100), "read", "2025-04-03");
    readThrough(mara, await addBook(100), "read", "2024-04-03");
    readThrough(mara, await addBook(100), "read", null);
    readThrough(mara, await addBook(100), "reading", null);
    readThrough(ben, await addBook(100), "abandoned", "2025-04-05");

    for (const userId of [mara, ben, undefined]) {
      const { booksPerMonth } = await stats(2025, userId);
      for (let month = 1; month <= 12; month++) {
        const res = await call(
          `/statistics/finished?year=2025&month=${month}${userId ? `&userId=${userId}` : ""}`,
        );
        expect(res.status).toBe(200);
        expect(res.body.items).toHaveLength(booksPerMonth[month - 1]);
      }
    }

    const february = await call("/statistics/finished?year=2025&month=2");
    expect(february.body.items).toEqual([
      {
        readingId: expect.any(String),
        user: { id: ben, name: "Ben" },
        book: {
          id: shared,
          title: "Book",
          authors: [],
          thumbnailUrl: null,
          pageCount: 200,
          duration: null,
        },
        endedOn: "2025-02-14",
        format: null,
        rating: null,
      },
      expect.objectContaining({
        user: { id: mara, name: "Admin" },
        endedOn: "2025-02-01",
      }),
    ]);
    const april = await call(
      `/statistics/finished?year=2025&month=4&userId=${ben}`,
    );
    expect(
      april.body.items.map((item: { endedOn: string }) => item.endedOn),
    ).toEqual(["2025-04-20", "2025-04-03"]);
  });

  it.each([
    ["in a year", "2025-02-01", "finished?year=2025"],
    ["without a date", null, "finished/undated?"],
  ])(
    "tells the rating, pages and length of a book finished %s",
    async (_, endedOn, path) => {
      const { mara, ben, addBook, readThrough, call } = await setup();
      const full = await addBook(320, true, 3_600_000);
      const bare = await addBook(null);
      readThrough(mara, full, "read", endedOn, [], 4);
      readThrough(ben, bare, "read", endedOn);

      const { body } = await call(`/statistics/${path}`);
      expect(body.items).toHaveLength(2);
      expect(body.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            user: { id: mara, name: "Admin" },
            rating: 4,
            book: expect.objectContaining({
              id: full,
              pageCount: 320,
              duration: 3_600_000,
            }),
          }),
          expect.objectContaining({
            user: { id: ben, name: "Ben" },
            rating: null,
            book: expect.objectContaining({
              id: bare,
              pageCount: null,
              duration: null,
            }),
          }),
        ]),
      );
    },
  );

  it("rejects an unknown user and a month outside 1 to 12", async () => {
    const { call } = await setup();
    expect(
      (await call("/statistics/finished?year=2025&month=1&userId=nobody"))
        .status,
    ).toBe(404);
    expect((await call("/statistics/finished?year=2025&month=13")).status).toBe(
      400,
    );
    expect((await call("/statistics/finished?year=2025&month=0")).status).toBe(
      400,
    );
  });
});

describe("books read in a month", () => {
  it("lists unfinished books too, one row per reader and book, most first", async () => {
    const { mara, ben, addBook, readThrough, call } = await setup();
    const reread = await addBook(100);
    const long = await addBook(600);
    readThrough(mara, reread, "read", "2025-03-02");
    readThrough(mara, reread, "read", "2025-03-20");
    readThrough(mara, long, "reading", null, [
      ["2025-02-01", 100],
      ["2025-03-05", 250],
      ["2025-03-06", 250],
    ]);
    readThrough(ben, long, "abandoned", null, [["2025-03-01", 300]]);
    readThrough(ben, reread, "reading", null, [["2025-03-01", 0]]);

    const res = await call("/statistics/read?year=2025&month=3&unit=pages");
    expect(
      res.body.items.map(
        (item: {
          user: { id: string };
          book: { id: string };
          amount: number;
        }) => [item.user.id, item.book.id, item.amount],
      ),
    ).toEqual([
      [ben, long, 300],
      [mara, reread, 200],
      [mara, long, 150],
    ]);
    expect(
      (await call("/statistics/read?year=2025&month=3&unit=time")).body.items,
    ).toEqual([]);
  });

  it("rejects an unknown user", async () => {
    const { call } = await setup();
    for (const path of [
      "read?year=2025&month=3&unit=pages&userId=nobody",
      "finished/undated?userId=nobody",
    ]) {
      expect((await call(`/statistics/${path}`)).status).toBe(404);
    }
  });
});

describe("by format", () => {
  type Finished = { readingId: string; format: ReadFormat | null };

  it("counts the year's finished books by format, in a fixed order", async () => {
    const { mara, ben, addBook, readThrough, stats } = await setup();
    const book = await addBook(100);
    const finish = (userId: string, date: string, format: ReadFormat | null) =>
      readThrough(userId, book, "read", date, [], null, format);
    finish(mara, "2025-01-01", null);
    finish(mara, "2025-02-01", "audiobook");
    finish(mara, "2025-03-01", "print");
    finish(mara, "2025-04-01", "print");
    finish(ben, "2025-05-01", "ebook");
    finish(ben, "2025-06-01", "print");
    finish(mara, "2024-01-01", "ebook");
    readThrough(mara, book, "reading", null, [], null, "ebook");

    expect((await stats(2025, mara)).byFormat).toEqual([
      { format: "print", books: 2 },
      { format: "audiobook", books: 1 },
      { format: null, books: 1 },
    ]);
    expect((await stats(2025)).byFormat).toEqual([
      { format: "print", books: 3 },
      { format: "ebook", books: 1 },
      { format: "audiobook", books: 1 },
      { format: null, books: 1 },
    ]);
    expect((await stats(2023, mara)).byFormat).toEqual([]);
  });

  it("lists exactly the reads behind each bar, also with a genre", async () => {
    const { call, mara, ben, addBook, readThrough, stats } = await setup();
    const book = await addBook(100);
    readThrough(mara, book, "read", "2025-01-01", [], null, "print");
    readThrough(mara, book, "read", "2025-02-01");
    readThrough(mara, book, "read", "2025-03-01");
    readThrough(ben, book, "read", "2025-04-01", [], null, "ebook");
    readThrough(ben, book, "read", null, [], null, "audiobook");

    for (const userId of [mara, ben, undefined]) {
      const user = userId ? `&userId=${userId}` : "";
      for (const { format, books } of (await stats(2025, userId)).byFormat) {
        for (const genre of ["", "&genreId=none"]) {
          const res = await call(
            `/statistics/finished?year=2025&format=${format ?? "none"}${genre}${user}`,
          );
          expect(res.body.items).toHaveLength(books);
          expect(res.body.items.map((item: Finished) => item.format)).toEqual(
            Array(books).fill(format),
          );
        }
      }
    }
    expect(
      (await call("/statistics/finished?year=2025&month=2&format=print")).body
        .items,
    ).toEqual([]);
    expect(
      (await call("/statistics/finished/undated")).body.items,
    ).toMatchObject([{ format: "audiobook" }]);
    const unknown = await call("/statistics/finished?year=2025&format=scroll");
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe("validation_failed");
  });

  it("keeps the format when the only copy is removed", async () => {
    const { call, mara, addBook, stats } = await setup();
    const book = await addBook(100);
    await call(`/reading/books/${book}/finish`, "POST", { date: "2025-03-01" });
    const before = (await stats(2025, mara)).byFormat;
    expect(before).toEqual([{ format: "print", books: 1 }]);

    const [copy] = (await call(`/books/${book}`)).body.copies;
    expect(
      (await call(`/books/${book}/copies/${copy.id}`, "DELETE")).status,
    ).toBeLessThan(300);
    expect((await stats(2025, mara)).byFormat).toEqual(before);
  });

  it("shows the format of what was read in a month", async () => {
    const { call, mara, addBook, readThrough } = await setup();
    const book = () => addBook(400, true, 36_000_000);
    const formats = new Map<string, ReadFormat | null>();
    const expected = async (format: ReadFormat | null) => {
      const id = await book();
      formats.set(id, format);
      return id;
    };
    const page = (n: number) => ({ page: n, automatic: true });
    readThrough(mara, await expected("ebook"), "reading", null, [
      ["2025-03-01", page(100)],
    ]);
    readThrough(mara, await expected("audiobook"), "abandoned", null, [
      ["2025-03-01", page(100)],
      ["2025-04-01", { time: 18_000_000 }],
    ]);
    readThrough(mara, await expected(null), "reading", null, [
      ["2025-03-01", 100],
    ]);
    // A finished read shows what is stored, not what was logged.
    readThrough(mara, await expected(null), "read", "2025-03-02", [
      ["2025-03-01", page(100)],
    ]);
    const twice = async (
      shown: ReadFormat | null,
      first: ReadFormat | null,
      second: ReadFormat | null,
    ) => {
      const id = await expected(shown);
      readThrough(mara, id, "read", "2025-03-02", [], null, first);
      readThrough(mara, id, "read", "2025-03-03", [], null, second);
    };
    await twice("print", "print", "print");
    await twice(null, "print", "ebook");
    await twice(null, "print", null);
    await twice(null, null, "print");
    // A read that adds nothing to the month has no say.
    const nothing = await expected("print");
    readThrough(mara, nothing, "read", "2025-03-02", [], null, "print");
    readThrough(mara, nothing, "reading", null, [["2025-03-03", page(0)]]);

    const res = await call("/statistics/read?year=2025&month=3&unit=pages");
    expect(
      new Map(
        res.body.items.map(
          (item: { book: { id: string }; format: ReadFormat | null }) => [
            item.book.id,
            item.format,
          ],
        ),
      ),
    ).toEqual(formats);
  });
});

describe("reading goals", () => {
  it("gets, sets, updates and removes the signed-in user's yearly goal", async () => {
    const { call } = await setup();
    expect(await call("/statistics/goals/2026")).toEqual({
      status: 200,
      body: { goal: null },
    });

    expect(
      await call("/statistics/goals/2026", "PUT", { books: 24, pages: null }),
    ).toEqual({
      status: 200,
      body: { year: 2026, books: 24, pages: null },
    });
    expect(await call("/statistics/goals/2026")).toEqual({
      status: 200,
      body: { goal: { year: 2026, books: 24, pages: null } },
    });

    // Updating the same year overwrites it.
    expect(
      await call("/statistics/goals/2026", "PUT", { books: 30, pages: 9000 }),
    ).toEqual({
      status: 200,
      body: { year: 2026, books: 30, pages: 9000 },
    });

    // Rejects empty or non-positive targets.
    expect(
      (
        await call("/statistics/goals/2026", "PUT", {
          books: null,
          pages: null,
        })
      ).status,
    ).toBe(400);
    expect(
      (await call("/statistics/goals/2026", "PUT", { books: 0, pages: null }))
        .status,
    ).toBe(400);

    // Deleting is idempotent.
    expect((await call("/statistics/goals/2026", "DELETE")).status).toBe(204);
    expect((await call("/statistics/goals/2026", "DELETE")).status).toBe(204);
    expect(await call("/statistics/goals/2026")).toEqual({
      status: 200,
      body: { goal: null },
    });
  });

  it("includes goal progress, pace and goal years in individual and household statistics", async () => {
    const { app, call, mara, ben, addBook, readThrough, stats } = await setup();
    const book1 = await addBook(300);
    const book2 = await addBook(400);
    readThrough(mara, book1, "read", "2026-02-01");
    readThrough(mara, book2, "read", "2026-03-01");
    readThrough(ben, book1, "read", "2026-04-01");

    await call("/statistics/goals/2026", "PUT", { books: 12, pages: 3650 });
    await call("/statistics/goals/2027", "PUT", { books: 24, pages: null });

    // 2026-02-01 is day 32 of 365: expected books = round(12*32/365) = 1,
    // expected pages = round(3650*32/365) = 320.
    const maraStats = await stats(2026, mara, "2026-02-01");
    expect(maraStats.years).toContain(2027);
    expect(maraStats.goal).toEqual({
      books: { target: 12, current: 2, pace: { status: "ahead", by: 1 } },
      pages: { target: 3650, current: 700, pace: { status: "ahead", by: 380 } },
    });
    expect(maraStats.memberGoals).toEqual([]);

    // Ben has no goal set.
    const benStats = await stats(2026, ben, "2026-02-01");
    expect(benStats.goal).toBeNull();
    expect(benStats.memberGoals).toEqual([]);

    // Household view shows only members who set a goal.
    const householdStats = await stats(2026, undefined, "2026-02-01");
    expect(householdStats.goal).toBeNull();
    expect(householdStats.memberGoals).toEqual([
      {
        user: { id: mara, name: "Admin" },
        books: { target: 12, current: 2, pace: { status: "ahead", by: 1 } },
        pages: {
          target: 3650,
          current: 700,
          pace: { status: "ahead", by: 380 },
        },
      },
    ]);

    // When Ben also sets a goal, household shows both in name order.
    const { token: benToken } = await app.signIn(
      "ben@example.com",
      "password123",
    );
    const benSet = await app.request("/api/v1/statistics/goals/2026", {
      method: "PUT",
      token: benToken ?? undefined,
      body: { books: 1, pages: null },
    });
    expect(benSet.status).toBe(200);

    const householdBoth = await stats(2026, undefined, "2026-02-01");
    expect(householdBoth.memberGoals).toEqual([
      {
        user: { id: mara, name: "Admin" },
        books: { target: 12, current: 2, pace: { status: "ahead", by: 1 } },
        pages: {
          target: 3650,
          current: 700,
          pace: { status: "ahead", by: 380 },
        },
      },
      {
        user: { id: ben, name: "Ben" },
        books: { target: 1, current: 1, pace: { status: "reached" } },
        pages: null,
      },
    ]);
  });
});
