import { createTestApp } from "@hootshelf/server/test";
import { describe, expect, test } from "vitest";
import { applyPull } from "./pull.ts";
import { removeReadingGoal, setReadingGoal } from "./queue.ts";
import type { LocalDb } from "./schema.ts";
import {
  finishedIn,
  finishedUndated,
  latestListened,
  listMembers,
  readInMonth,
  statistics,
  statisticsYears,
} from "./statistics.ts";
import { sync } from "./sync.ts";
import {
  type Api,
  addListeningCases,
  addPdf,
  buildLibrary,
  type Library,
  largeLibrary,
  localCopy,
  ok,
  pullInto,
  queueHousehold,
  signInAdmin,
  stageAudiobook,
} from "./test/fixture.ts";

/**
 * Cases the shared fixture lacks: finished reads in 2025 and on several days
 * of 2026, a page going back between entries, a dated read without entries
 * whose book got its page count later, progress in a year without finished
 * reads, a finished book the household does not own, genres finished equally
 * often, a member without reads who has the same name as another, finished
 * reads in every format and without one, and a read the app logged but did not
 * finish.
 */
async function addStatisticsCases({ admin, member, books }: Library) {
  const { api } = admin;
  const setStatus = (
    by: Api,
    bookId: string,
    status: "want" | "reading" | "abandoned",
    date: string,
  ) =>
    ok(
      by.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status, date },
      }),
    );
  const progress = (by: Api, bookId: string, date: string, page: number) =>
    ok(
      by.reading.books[":bookId"].progress.$post({
        param: { bookId },
        json: { date, page },
      }),
    );
  const finish = (by: Api, bookId: string, date: string | null) =>
    ok(
      by.reading.books[":bookId"].finish.$post({
        param: { bookId },
        json: { date },
      }),
    );

  await setStatus(api, books.frankenstein, "reading", "2025-05-01");
  await progress(api, books.frankenstein, "2025-05-10", 100);
  await progress(api, books.frankenstein, "2025-05-20", 90);
  await finish(api, books.frankenstein, "2025-06-01");
  await finish(api, books.apples, "2025-06-01");
  await ok(
    api.books[":id"].$patch({
      param: { id: books.apples },
      json: { pageCount: 120 },
    }),
  );
  await finish(api, books.quiz, "2026-03-15");
  await finish(api, books.messiah, "2026-08-01");
  await finish(api, books.letters, "2026-08-01");

  await setStatus(member.api, books.letters, "reading", "2024-12-01");
  await progress(member.api, books.letters, "2024-12-30", 50);
  await finish(member.api, books.borrowed, "2026-11-20");
  await finish(member.api, books.earthsea, null);
  await ok(
    member.api.reading.books[":bookId"].progress.$post({
      param: { bookId: books.emma },
      json: { date: "2026-11-06", page: 90, automatic: true },
    }),
  );
  const rate = (by: Api, bookId: string, rating: number) =>
    ok(
      by.reading.books[":bookId"].review.$put({
        param: { bookId },
        json: { rating, note: null },
      }),
    );
  await rate(api, books.quiz, 5);
  await rate(api, books.messiah, 4);
  await rate(member.api, books.borrowed, 2);
  const readAs = (
    by: Api,
    bookId: string,
    format: "ebook" | "audiobook" | null,
  ) =>
    ok(
      by.reading.books[":bookId"].review.$put({
        param: { bookId },
        json: { format },
      }),
    );
  await readAs(api, books.quiz, "audiobook");
  await readAs(api, books.messiah, "ebook");
  await readAs(api, books.letters, null);
  await readAs(member.api, books.earthsea, "ebook");

  await ok(
    api.statistics.goals[":year"].$put({
      param: { year: "2026" },
      json: { books: 12, pages: 3000 },
    }),
  );
  await ok(
    api.statistics.goals[":year"].$put({
      param: { year: "2027" },
      json: { books: 24, pages: null },
    }),
  );
  await ok(
    member.api.statistics.goals[":year"].$put({
      param: { year: "2026" },
      json: { books: null, pages: 1000 },
    }),
  );

  const namesake = await ok(
    api.users.$post({
      json: { name: "Ben", email: "ben2@example.com", password: "password123" },
    }),
  );
  return { namesake: namesake.id };
}

async function setup() {
  const library = await buildLibrary(createTestApp());
  const extra = await addStatisticsCases(library);
  const db = localCopy();
  await pullInto(db, library.admin.api);
  return { ...library, ...extra, db };
}

/** The day both sides count the year's days up to, as `GET /statistics` takes it. */
const today = "2026-11-23";

describe("statistics parity", () => {
  test("equal GET /statistics for every member, the household and year", async () => {
    const { db, admin, member, namesake } = await setup();
    const thisYear = Number(today.slice(0, 4));
    const years = [2023, 2024, 2025, 2026, thisYear, thisYear + 1];
    for (const userId of [admin.id, member.id, namesake, undefined]) {
      for (const year of years) {
        const remote = await ok(
          member.api.statistics.$get({
            query: { year: String(year), userId, today },
          }),
        );
        const local = statistics(db, userId, year, today);
        expect(local, `${userId} ${year}`).toEqual(remote);
      }
    }

    const res = await admin.api.statistics.$get({
      query: { year: "2026", userId: "unknown", today },
    });
    expect(res.status).toBe(404);
    expect(statistics(db, "unknown", 2026, today)).toBeNull();
  });

  test("the data covers the rules", async () => {
    const { db, admin, member, genres } = await setup();
    const mine2025 = statistics(db, admin.id, 2025, today);
    // Frankenstein: 100, then 0 going back to 90, then 190 on finishing at
    // 280; Äpfel und Birnen: its 120 pages on the finish date.
    expect(mine2025?.pagesPerMonth.slice(4, 6)).toEqual([100, 310]);
    expect(mine2025?.pagesPerDay).toBe(Math.round(410 / 365));
    // The Hobbit's 310 and 300 are capped at its later page count of 250.
    const mine2026 = statistics(db, admin.id, 2026, today);
    expect(mine2026?.pagesPerMonth.slice(9, 11)).toEqual([250, 420]);
    expect(mine2026?.byGenre.map((g) => g.books)).toEqual([1, 1, 1, 1]);
    expect(mine2026?.byGenre.at(-1)?.genre).toBeNull();
    expect(mine2026?.byFormat).toEqual([
      { format: "print", books: 1 },
      { format: "ebook", books: 1 },
      { format: "audiobook", books: 1 },
      { format: null, books: 1 },
    ]);
    // Emma is still being read, and the app logged its last pages.
    const november = readInMonth(db, {
      userId: member.id,
      year: 2026,
      month: 11,
      unit: "pages",
    });
    expect(november?.items).toContainEqual(
      expect.objectContaining({ amount: 90, format: "ebook" }),
    );

    const household = statistics(db, undefined, 2026, today);
    expect(household?.byGenre[0]).toMatchObject({
      genre: { id: genres.fantasy },
      books: 2,
    });
    expect(household?.notInLibrary).toBe(1);
    // Letters is not rated, so it does not count.
    expect(mine2026?.averageRating).toBe(4.5);
    expect(household?.averageRating).toBe(3.7);
    expect(mine2025?.averageRating).toBeNull();
    expect(statistics(db, member.id, 2024, today)).toMatchObject({
      booksFinished: 0,
      pagesRead: 0,
      years: [2024, 2026],
      undated: 1,
    });
    expect(statistics(db, admin.id, 2027, today)?.pagesPerDay).toBe(0);
    expect(statistics(db, admin.id, 2026, "2026-01-31")?.pagesPerDay).toBe(
      Math.round(670 / 31),
    );
  });

  test("the members equal GET /statistics/members", async () => {
    const { db, admin, member, namesake } = await setup();
    expect(listMembers(db)).toEqual(
      await ok(admin.api.statistics.members.$get()),
    );
    expect(listMembers(db).items.map((m) => m.id)).toEqual([
      admin.id,
      ...[member.id, namesake].sort(),
    ]);
  });

  test("finishedIn equals GET /statistics/finished and matches booksPerMonth", async () => {
    const { db, admin, member, namesake } = await setup();
    for (const userId of [admin.id, member.id, namesake, undefined]) {
      for (const year of [2025, 2026]) {
        const stats = statistics(db, userId, year, today);
        expect(stats).not.toBeNull();
        for (let month = 1; month <= 12; month++) {
          const remote = await ok(
            member.api.statistics.finished.$get({
              query: {
                year: String(year),
                month: String(month),
                userId,
              },
            }),
          );
          const local = finishedIn(db, { userId, year, month });
          expect(local, `${userId} ${year}-${month}`).toEqual(remote);
          expect(local?.items.length, `${userId} ${year}-${month}`).toBe(
            stats?.booksPerMonth[month - 1],
          );
        }
      }
    }

    const res = await admin.api.statistics.finished.$get({
      query: { year: "2026", month: "3", userId: "unknown" },
    });
    expect(res.status).toBe(404);
    expect(
      finishedIn(db, { userId: "unknown", year: 2026, month: 3 }),
    ).toBeNull();
  });

  test("finishedIn orders newest endedOn first and lists a book once per reader in the household", async () => {
    const library = await buildLibrary(createTestApp());
    const { admin, member, books } = library;
    const finish = (by: Api, bookId: string, date: string) =>
      ok(
        by.reading.books[":bookId"].finish.$post({
          param: { bookId },
          json: { date },
        }),
      );
    await finish(admin.api, books.frankenstein, "2026-04-10");
    await finish(member.api, books.frankenstein, "2026-04-20");
    await finish(admin.api, books.apples, "2026-04-20");

    const db = localCopy();
    await pullInto(db, admin.api);

    const household = finishedIn(db, { year: 2026, month: 4 });
    const remote = await ok(
      admin.api.statistics.finished.$get({
        query: { year: "2026", month: "4" },
      }),
    );
    expect(household).toEqual(remote);
    expect(
      household?.items.map((item) => ({
        bookId: item.book.id,
        userId: item.user.id,
        endedOn: item.endedOn,
      })),
    ).toEqual([
      { bookId: books.frankenstein, userId: member.id, endedOn: "2026-04-20" },
      { bookId: books.apples, userId: admin.id, endedOn: "2026-04-20" },
      { bookId: books.frankenstein, userId: admin.id, endedOn: "2026-04-10" },
    ]);
    expect(household?.items.length).toBe(
      statistics(db, undefined, 2026, today)?.booksPerMonth[3],
    );
  });
});

describe("the books behind the other bars", () => {
  test("equal the API's and add up to the bars", async () => {
    const server = createTestApp();
    const library = await buildLibrary(server);
    await addStatisticsCases(library);
    await addListeningCases(server, library);
    const { admin, member } = library;
    const { statistics: api } = member.api;
    const db = localCopy();
    await pullInto(db, admin.api);
    const sum = (list: { items: { amount: number }[] } | null) =>
      list?.items.reduce((total, item) => total + item.amount, 0);

    for (const userId of [admin.id, member.id, undefined]) {
      const undated = finishedUndated(db, userId);
      expect(undated).toEqual(
        await ok(api.finished.undated.$get({ query: { userId } })),
      );
      expect(undated?.items.length).toBe(
        statistics(db, userId, 2026, today)?.undated,
      );
      for (const year of [2024, 2025, 2026]) {
        const stats = statistics(db, userId, year, today);
        const inYear = finishedIn(db, { userId, year });
        expect(inYear).toEqual(
          await ok(
            api.finished.$get({ query: { userId, year: String(year) } }),
          ),
        );
        expect(inYear?.items.length).toBe(stats?.booksFinished);
        for (const { genre, books } of stats?.byGenre ?? []) {
          const genreId = genre?.id ?? "none";
          const inGenre = finishedIn(db, { userId, year, genreId });
          expect(inGenre).toEqual(
            await ok(
              api.finished.$get({
                query: { userId, year: String(year), genreId },
              }),
            ),
          );
          expect(inGenre?.items.length).toBe(books);
        }
        for (const { format, books } of stats?.byFormat ?? []) {
          const query = { userId, year, format: format ?? ("none" as const) };
          const inFormat = finishedIn(db, query);
          expect(inFormat).toEqual(
            await ok(
              api.finished.$get({ query: { ...query, year: String(year) } }),
            ),
          );
          expect(inFormat?.items.length).toBe(books);
        }
        for (let month = 1; month <= 12; month++) {
          for (const unit of ["pages", "time"] as const) {
            const read = readInMonth(db, { userId, year, month, unit });
            expect(read).toEqual(
              await ok(
                api.read.$get({
                  query: {
                    userId,
                    year: String(year),
                    month: String(month),
                    unit,
                  },
                }),
              ),
            );
            const bars =
              unit === "pages" ? stats?.pagesPerMonth : stats?.timePerMonth;
            expect(sum(read), `${userId} ${year}-${month} ${unit}`).toBe(
              bars?.[month - 1],
            );
          }
        }
      }
    }
    expect(
      finishedIn(db, { year: 2026 })?.items.map(({ user, rating }) => [
        user.id,
        rating,
      ]),
    ).toEqual(
      expect.arrayContaining([
        [admin.id, 5],
        [admin.id, null],
        [member.id, 2],
      ]),
    );
    expect(finishedUndated(db, "unknown")).toBeNull();
    expect(
      readInMonth(db, {
        userId: "unknown",
        year: 2026,
        month: 1,
        unit: "pages",
      }),
    ).toBeNull();
  });
});

describe("statistics parity with listening time", () => {
  test("equal GET /statistics with time entries, for every member and year", async () => {
    const server = createTestApp();
    const library = await buildLibrary(server);
    await addListeningCases(server, library);
    const db = localCopy();
    await pullInto(db, library.admin.api);
    const { admin, member } = library;
    for (const userId of [admin.id, member.id, undefined]) {
      for (const year of [2025, 2026, Number(today.slice(0, 4))]) {
        const remote = await ok(
          member.api.statistics.$get({
            query: { year: String(year), userId, today },
          }),
        );
        expect(
          statistics(db, userId, year, today),
          `${userId} ${year}`,
        ).toEqual(remote);
      }
    }
  });

  test("counts a book finished before its audiobook came as time when that is its only form", async () => {
    const server = createTestApp();
    const { admin } = await signInAdmin(server);
    const { api } = admin;
    const finishThenAdd = async (title: string, file: string) => {
      const { id } = await ok(
        api.books.$post({ json: { title, authors: [], wantToRead: true } }),
      );
      await ok(
        api.reading.books[":bookId"].finish.$post({
          param: { bookId: id },
          json: { date: "2026-04-10" },
        }),
      );
      const upload = await stageAudiobook(server, api, title, [file]);
      await ok(
        api.books[":id"].files.$post({ param: { id }, json: { upload } }),
      );
      return ok(
        api.books[":id"].$patch({ param: { id }, json: { pageCount: 300 } }),
      );
    };
    const heard = await finishThenAdd("Heard", "01 one.mp3");
    const both = await finishThenAdd("Heard And Read", "chaptered.mp3");
    await addPdf(api, both.id);
    const db = localCopy();
    await pullInto(db, api);

    const local = statistics(db, admin.id, 2026, today);
    expect(local).toEqual(
      await ok(
        api.statistics.$get({
          query: { year: "2026", userId: admin.id, today },
        }),
      ),
    );
    expect(heard.duration).toBeGreaterThan(0);
    expect(local).toMatchObject({
      booksFinished: 2,
      pagesRead: 300,
      timeListened: heard.duration,
    });
  });

  test("counts a finished audiobook as time, never as pages", async () => {
    const { admin } = await signInAdmin(createTestApp());
    const { api } = admin;
    const hear = async (duration?: number) => {
      const { id } = await ok(
        api.books.$post({
          json: {
            title: "Heard",
            authors: [],
            pageCount: 300,
            duration,
            copy: {},
          },
        }),
      );
      const book = { param: { bookId: id } };
      await ok(
        api.reading.books[":bookId"].finish.$post({
          ...book,
          json: { date: "2026-04-10" },
        }),
      );
      await ok(
        api.reading.books[":bookId"].review.$put({
          ...book,
          json: { format: "audiobook" },
        }),
      );
    };
    await hear(36_000_000);
    await hear();
    const db = localCopy();
    await pullInto(db, api);

    const local = statistics(db, admin.id, 2026, today);
    expect(local).toEqual(
      await ok(
        api.statistics.$get({
          query: { year: "2026", userId: admin.id, today },
        }),
      ),
    );
    expect(local).toMatchObject({
      booksFinished: 2,
      pagesRead: 0,
      timeListened: 36_000_000,
    });
  });

  test("counts each entry's stretch in its own unit", async () => {
    const server = createTestApp();
    const { admin, addMember } = await signInAdmin(server);
    const member = await addMember("Ben", "ben@example.com");
    await addListeningCases(server, { admin, member });
    const db = localCopy();
    await pullInto(db, admin.api);
    const mine = statistics(db, admin.id, 2026, "2026-12-31");
    // Both Totals: 120 pages, then 21.6 h (10.8 h more), then on 3 April 25 h
    // (3.4 h more) before page 300, which adds only the 22 pages beyond that
    // share. Audio Only: 4 h, 10 h more, the finish adds the other 22 h.
    // Late Audio: its length on the finish date. Orphan Time: the time entry
    // has no share, so 100 and 50 pages.
    expect(mine?.pagesPerMonth.slice(2, 6)).toEqual([120, 22, 0, 150]);
    expect(mine?.timePerMonth.slice(1, 5)).toEqual([
      36_000_000, 10_800_000, 3_400_000, 18_000_000,
    ]);
    expect(mine?.timeListened).toBe(68_200_000);
    expect(
      mine?.listened.map(({ book, status, startedOn, endedOn, time }) => [
        book.title,
        status,
        startedOn,
        endedOn,
        time,
      ]),
    ).toEqual([
      ["Audio Only", "read", "2026-02-01", "2026-02-10", 36_000_000],
      ["Late Audio", "read", null, "2026-05-10", 18_000_000],
      ["Both Totals", "reading", "2026-03-01", null, 14_200_000],
    ]);
    expect(statistics(db, admin.id, 2025, "2026-12-31")?.listened).toEqual([]);
  });
});

describe("statistics at the size of a real household", () => {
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

  test("answers with a fixed number of statements, quickly", () => {
    const small = copyOfSize(30);
    const large = copyOfSize(3000);
    const queries = [
      (db: LocalDb) => statistics(db, "user-1", 2026, "2026-11-23"),
      (db: LocalDb) => statistics(db, undefined, 2026, "2026-11-23"),
      (db: LocalDb) =>
        finishedIn(db, { userId: "user-1", year: 2026, month: 6 }),
      (db: LocalDb) => finishedIn(db, { year: 2026, month: 6 }),
      (db: LocalDb) => finishedIn(db, { year: 2026 }),
      (db: LocalDb) => finishedUndated(db, undefined),
      (db: LocalDb) => readInMonth(db, { year: 2026, month: 6, unit: "pages" }),
      (db: LocalDb) => listMembers(db),
    ];
    let listened = 0;
    large((db) => {
      listened =
        statistics(db, undefined, 2026, "2026-11-23")?.listened.length ?? 0;
    });
    expect(listened).toBe(400);
    for (const query of queries) {
      const many = large(query);
      expect(many.statements).toBe(small(query).statements);
      expect(many.ms).toBeLessThan(250);
    }
  });
});

describe("queued reading goal changes", () => {
  test("sets, updates and removes a goal locally and syncs to the server", async () => {
    const h = await queueHousehold(createTestApp());

    setReadingGoal(h.db, h.actor, { year: 2027, books: 24, pages: 8000 });
    expect(statistics(h.db, h.admin.id, 2027, "2026-12-20")?.goal).toEqual({
      books: { target: 24, current: 0, pace: { status: "upcoming" } },
      pages: { target: 8000, current: 0, pace: { status: "upcoming" } },
    });

    const synced = await sync(h.db, h.server);
    expect(synced).toEqual({ status: "synced" });
    expect(
      await ok(
        h.admin.api.statistics.goals[":year"].$get({ param: { year: "2027" } }),
      ),
    ).toEqual({ goal: { year: 2027, books: 24, pages: 8000 } });

    removeReadingGoal(h.db, h.actor, { year: 2027 });
    expect(statistics(h.db, h.admin.id, 2027, "2026-12-20")?.goal).toBeNull();

    const afterRemove = await sync(h.db, h.server);
    expect(afterRemove).toEqual({ status: "synced" });
    expect(
      await ok(
        h.admin.api.statistics.goals[":year"].$get({ param: { year: "2027" } }),
      ),
    ).toEqual({ goal: null });
  });
});

describe("statistics years", () => {
  test("offers this year and the years with data, the latest first", () => {
    expect(statisticsYears(2026, [2023, 2025, 2019])).toEqual([
      2026, 2025, 2023, 2019,
    ]);
  });

  test("offers next year once it has data, and none beyond it", () => {
    expect(statisticsYears(2026, [2026, 2027, 2028, 2031])).toEqual([
      2027, 2026,
    ]);
  });

  test("offers this year without data", () => {
    expect(statisticsYears(2026, [])).toEqual([2026]);
  });
});

describe("the latest listened", () => {
  const read = (
    title: string,
    startedOn: string | null,
    endedOn: string | null,
    status: "read" | "reading" | "abandoned" = "read",
  ) => ({ title, startedOn, endedOn, status });

  test("begins with what is being listened to, then the last finished", () => {
    const reads = [
      read("No dates", null, null),
      read("Finished in May", "2026-01-02", "2026-05-10"),
      read("Started in March", "2026-03-01", null, "reading"),
      read("Stopped in June", "2026-06-01", "2026-06-03", "abandoned"),
      read("Started in April", "2026-04-01", null, "reading"),
      read("Finished in July", null, "2026-07-01"),
    ];
    expect(latestListened(reads).map(({ title }) => title)).toEqual([
      "Started in April",
      "Started in March",
      "Finished in July",
      "Stopped in June",
      "Finished in May",
      "No dates",
    ]);
    expect(reads[0]?.title).toBe("No dates");
  });
});
