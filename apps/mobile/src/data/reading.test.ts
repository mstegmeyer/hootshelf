import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createApi } from "./api.ts";
import { applyPull } from "./pull.ts";
import { wantedBooks } from "./queue-lookups.ts";
import {
  finishedByMonth,
  getMyReading,
  householdReading,
  listAbandoned,
  listCurrent,
  listFinished,
  listHouseholdActivity,
  listHouseholdCurrent,
  listHouseholdWishlists,
  listWanted,
  nextBooks,
} from "./reading.ts";
import { copy, type LocalDb } from "./schema.ts";
import {
  type Api,
  addAudiobooks,
  addListeningCases,
  allPages,
  buildLibrary,
  type Library,
  largeLibrary,
  localCopy,
  ok,
  pullInto,
  signInAdmin,
  type TestApp,
} from "./test/fixture.ts";

/**
 * Cases the shared fixture lacks: a book wanted while only borrowed (from two
 * people), one wanted after its loan was returned, one wanted again after
 * being finished, finished reads in several years and on the same day, more
 * undated and abandoned reads, a book borrowed from two people on the same
 * day, and a third member with the same name as the second.
 */
async function addReadingCases(server: TestApp, library: Library) {
  const { admin, member, books } = library;
  const { api } = admin;
  const setStatus = (
    by: Api,
    bookId: string,
    status: "want" | "reading" | "abandoned",
    date = "2026-11-01",
  ) =>
    ok(
      by.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status, date },
      }),
    );
  const finish = (by: Api, bookId: string, date: string | null) =>
    ok(
      by.reading.books[":bookId"].finish.$post({
        param: { bookId },
        json: { date },
      }),
    );

  await ok(
    api.loans.borrowed.$post({
      json: {
        bookId: books.borrowed,
        contact: { name: "Nora" },
        startedOn: "2026-10-20",
      },
    }),
  );
  await setStatus(api, books.borrowed, "want");

  const returnedBorrow = await ok(
    api.books.$post({
      json: {
        title: "Returned Loan",
        authors: ["Paula Paul"],
        borrowedFrom: { name: "Paul" },
        borrowedOn: "2026-09-01",
      },
    }),
  );
  const borrowedLoans = await ok(api.loans.borrowed.$get({ query: {} }));
  const returnedLoan = borrowedLoans.items.find(
    (l) => l.book.id === returnedBorrow.id,
  );
  await ok(
    api.loans[":id"].return.$post({
      param: { id: returnedLoan?.id ?? "" },
      json: { endedOn: "2026-09-30" },
    }),
  );
  await setStatus(member.api, returnedBorrow.id, "want");
  await setStatus(api, books.wanted, "want");
  await setStatus(member.api, books.ebook, "want");
  await setStatus(member.api, books.hobbit, "want");

  const sameDayBorrow = await ok(
    api.books.$post({
      json: {
        title: "Two Lenders",
        authors: [],
        borrowedFrom: { name: "Anna" },
        borrowedOn: "2026-10-25",
      },
    }),
  );
  await ok(
    api.loans.borrowed.$post({
      json: {
        bookId: sameDayBorrow.id,
        contact: { name: "Zoe" },
        startedOn: "2026-10-25",
      },
    }),
  );
  await setStatus(member.api, sameDayBorrow.id, "reading");

  await setStatus(api, books.frankenstein, "reading", "2025-05-01");
  await finish(api, books.frankenstein, "2025-06-01");
  await finish(api, books.apples, "2025-06-01");
  await finish(api, books.quiz, "2026-03-15");
  await finish(api, books.messiah, null);
  await finish(member.api, books.emmaShouting, null);
  await setStatus(api, books.emmaShouting, "abandoned", "2026-11-15");
  await setStatus(member.api, books.emma, "abandoned", "2026-11-20");

  const created = await ok(
    api.users.$post({
      json: { name: "Ben", email: "ben2@example.com", password: "password123" },
    }),
  );
  const { token } = await server.signIn("ben2@example.com", "password123");
  const namesake = {
    id: created.id,
    api: createApi(
      "http://server.test",
      token ?? "",
      async (input, init) => await server.app.request(input, init),
    ),
  };
  await setStatus(namesake.api, books.dune, "reading");
  await finish(namesake.api, books.momo, "2026-11-02");

  return {
    namesake,
    returnedBorrow: returnedBorrow.id,
    sameDayBorrow: sameDayBorrow.id,
  };
}

async function setup() {
  const server = createTestApp();
  const library = await buildLibrary(server);
  const extra = await addReadingCases(server, library);
  const db = localCopy();
  await pullInto(db, library.admin.api);
  return { ...library, ...extra, db };
}

const limit = "2";
const years = [2024, 2025, 2026, 2027, 26] as const;

describe("reading parity", () => {
  test("every list equals the API's, all pages together, for every user", async () => {
    const { db, admin, member, namesake } = await setup();
    for (const user of [admin, member, namesake]) {
      const { reading } = user.api;
      expect(listCurrent(db, user.id), "current").toEqual(
        await ok(reading.current.$get()),
      );
      for (const reach of ["within", "wishlist"] as const) {
        expect(listWanted(db, user.id, reach), reach).toEqual(
          await allPages((cursor) =>
            ok(reading.want.$get({ query: { reach, cursor, limit } })),
          ),
        );
      }
      for (const year of [...years, "undated"] as const) {
        expect(listFinished(db, user.id, year), String(year)).toEqual(
          await allPages((cursor) =>
            ok(
              reading.finished.$get({
                query: { year: String(year), cursor, limit },
              }),
            ),
          ),
        );
      }
      const wishlists = await ok(reading.household.wishlists.$get());
      expect(listHouseholdWishlists(db, user.id), "wishlists").toEqual({
        items: wishlists.items.map(({ user, wishes }) => ({
          user,
          wishes: wishes.map(({ id, book }) => ({ id, book })),
        })),
      });
      expect(listAbandoned(db, user.id), "abandoned").toEqual(
        await allPages((cursor) =>
          ok(reading.abandoned.$get({ query: { cursor, limit } })),
        ),
      );
    }
  });

  test("the lists cover the cases they are meant to", async () => {
    const { db, admin, member, books, returnedBorrow, sameDayBorrow } =
      await setup();
    const bookIds = (list: { items: { book: { id: string } }[] }) =>
      list.items.map((item) => item.book.id);

    const within = listWanted(db, admin.id, "within");
    expect(bookIds(within)).toEqual([books.borrowed, books.earthsea]);
    expect(within.items[0]).toMatchObject({
      inLibrary: false,
      borrowedFrom: "Nora",
    });
    expect(bookIds(listWanted(db, admin.id, "wishlist"))).toEqual([
      books.wanted,
    ]);
    expect(bookIds(listWanted(db, member.id, "wishlist"))).toEqual([
      returnedBorrow,
      books.wanted,
    ]);
    expect(bookIds(listWanted(db, member.id, "within"))).toContain(books.ebook);
    expect(
      listHouseholdWishlists(db, admin.id).items.map((list) => list.user.id),
    ).toEqual([member.id]);

    const lenders = await ok(admin.api.loans.borrowed.$get({ query: {} }));
    const firstLoan = lenders.items
      .filter((l) => l.book.id === sameDayBorrow)
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    expect(
      listCurrent(db, member.id).items.find((i) => i.book.id === sameDayBorrow)
        ?.borrowedFrom,
    ).toBe(firstLoan?.contact.name);

    const sameDay = listFinished(db, admin.id, 2025);
    expect(bookIds(sameDay).sort()).toEqual(
      [books.frankenstein, books.apples].sort(),
    );
    const readThroughIds = sameDay.items.map((item) => item.id);
    expect(readThroughIds).toEqual([...readThroughIds].sort().reverse());
    expect(listFinished(db, admin.id, "undated").total).toBe(2);
    expect(listFinished(db, member.id, 2026).items).toHaveLength(1);
    expect(bookIds(listAbandoned(db, admin.id))).toEqual([
      books.emmaShouting,
      books.letters,
    ]);
    const current = listCurrent(db, admin.id).items;
    expect(current.find((i) => i.book.id === books.dune)?.page).toBe(170);
  });

  test("a book's reading equals GET /reading/books/{id} for every user and book", async () => {
    const { db, admin, member, namesake, books } = await setup();
    for (const user of [admin, member, namesake]) {
      for (const bookId of Object.values(books)) {
        const remote = await ok(
          user.api.reading.books[":bookId"].$get({ param: { bookId } }),
        );
        expect(getMyReading(db, user.id, bookId), bookId).toEqual(remote);
      }
    }
    expect(getMyReading(db, member.id, books.wanted)?.onWishlist).toBe(true);
    expect(getMyReading(db, admin.id, books.earthsea)?.onWishlist).toBe(false);
    expect(getMyReading(db, admin.id, books.borrowed)?.borrowedFrom).toBe(
      "Nora",
    );
    expect(
      getMyReading(db, admin.id, books.frankenstein)?.current?.format,
    ).toBe("print");
    const hobbit = getMyReading(db, admin.id, books.hobbit);
    expect(hobbit?.current).toMatchObject({ status: "reading", page: 300 });
    expect(hobbit?.earlier).toEqual([
      expect.objectContaining({ status: "read", endedOn: "2026-10-10" }),
    ]);

    const res = await admin.api.reading.books[":bookId"].$get({
      param: { bookId: "unknown" },
    });
    expect(res.status).toBe(404);
    expect(getMyReading(db, admin.id, "unknown")).toBeNull();
  });

  test("what could come next equals GET /reading/books/{id}/next for every user and book", async () => {
    const { db, admin, member, namesake, books } = await setup();
    for (const user of [admin, member, namesake]) {
      for (const bookId of Object.values(books)) {
        const remote = await ok(
          user.api.reading.books[":bookId"].next.$get({ param: { bookId } }),
        );
        expect(nextBooks(db, user.id, bookId), bookId).toEqual(remote);
      }
    }
    expect(nextBooks(db, admin.id, books.dune)?.items).toMatchObject([
      { bookId: books.borrowed, why: "series", position: 1.5, borrowed: true },
      { bookId: books.earthsea, why: "want", locationPath: ["Living room"] },
    ]);
    // Its only copy is lent.
    expect(
      nextBooks(db, member.id, books.borrowed)?.items.map((next) => next.why),
    ).not.toContain("series");
    expect(nextBooks(db, member.id, books.wanted)?.items[0]).toMatchObject({
      bookId: books.dune,
      why: "series",
      wanted: true,
      locationPath: ["Study"],
      coverUrl: expect.stringMatching(/&c=/),
    });

    const res = await admin.api.reading.books[":bookId"].next.$get({
      param: { bookId: "unknown" },
    });
    expect(res.status).toBe(404);
    expect(nextBooks(db, admin.id, "unknown")).toBeNull();
  });

  test("the next volume is past one of which nothing is here, but never past a lent one, like the API", async () => {
    const server = createTestApp();
    const { admin, addMember } = await signInAdmin(server);
    const ben = await addMember("Ben", "ben@example.com");
    type NewBook = Parameters<Api["books"]["$post"]>[0]["json"];
    const volume = (
      seriesPosition: number,
      ownership: Partial<NewBook>,
      by = admin.api,
    ) =>
      ok(
        by.books.$post({
          json: {
            title: `Volume ${seriesPosition}`,
            authors: [],
            seriesName: "Saga",
            seriesPosition,
            ...ownership,
          },
        }),
      );
    const first = await volume(1, { copy: {} });
    await volume(2, { wantToRead: true }, ben.api);
    await volume(3, {
      borrowedFrom: { name: "Lena" },
      borrowedOn: "2026-09-01",
    });
    const borrowed = await ok(admin.api.loans.borrowed.$get({ query: {} }));
    await ok(
      admin.api.loans[":id"].return.$post({
        param: { id: borrowed.items[0]?.id ?? "" },
        json: { endedOn: "2026-09-30" },
      }),
    );
    const fourth = await volume(4, { copy: {} });
    await volume(5, { copy: {} });
    const both = async () => {
      const db = localCopy();
      await pullInto(db, admin.api);
      const remote = await ok(
        admin.api.reading.books[":bookId"].next.$get({
          param: { bookId: first.id },
        }),
      );
      expect(nextBooks(db, admin.id, first.id)).toEqual(remote);
      return remote.items.map((next) => next.title);
    };

    expect(await both()).toEqual(["Volume 4"]);
    await ok(
      admin.api.loans.lent.$post({
        json: {
          copyId: fourth.copies[0]?.id ?? "",
          contact: { name: "Tom" },
          startedOn: "2026-11-01",
        },
      }),
    );
    expect(await both()).toEqual([]);
  });

  test("no other edition of the book or of the next volume is offered, like the API", async () => {
    const server = createTestApp();
    const { admin } = await signInAdmin(server);
    const { books, reading } = admin.api;
    const add = async (title: string, seriesPosition?: number | null) => {
      const series =
        seriesPosition === undefined
          ? {}
          : { seriesName: "Dune", seriesPosition };
      const { id } = await ok(
        books.$post({ json: { title, authors: [], copy: {}, ...series } }),
      );
      return id;
    };
    const want = async (bookId: string) =>
      ok(
        reading.books[":bookId"].$put({
          param: { bookId },
          json: { status: "want", date: "2026-12-31" },
        }),
      );
    const dune = await add("Dune", 1);
    await want(await add("Dune, other edition", 1));
    await want(await add("A Messiah", 2));
    await want(await add("B Messiah", 2));
    await want(await add("The Dune Companion", null));
    await want(await add("Momo"));
    const db = localCopy();
    await pullInto(db, admin.api);

    const local = nextBooks(db, admin.id, dune);
    expect(local).toEqual(
      await ok(reading.books[":bookId"].next.$get({ param: { bookId: dune } })),
    );
    const [first, ...others] = local?.items.map((next) => next.title) ?? [];
    expect(first).toBe("A Messiah");
    expect(others.sort()).toEqual(["Momo", "The Dune Companion"]);
  });

  test("the household's reading equals GET /reading/books/{id}/household", async () => {
    const { db, admin, member, namesake, books } = await setup();
    for (const user of [admin, member, namesake]) {
      for (const bookId of Object.values(books)) {
        const remote = await ok(
          user.api.reading.books[":bookId"].household.$get({
            param: { bookId },
          }),
        );
        expect(householdReading(db, user.id, bookId), bookId).toEqual(remote);
      }
    }
    expect(
      householdReading(db, admin.id, books.dune)?.items.map((r) => r.user.id),
    ).toEqual([namesake.id, member.id]);

    const res = await admin.api.reading.books[":bookId"].household.$get({
      param: { bookId: "unknown" },
    });
    expect(res.status).toBe(404);
    expect(householdReading(db, admin.id, "unknown")).toBeNull();
  });

  test("household activity and current reading equal the API", async () => {
    const server = createTestApp();
    const library = await buildLibrary(server);
    await addReadingCases(server, library);
    // Books added around midnight in the Azores (UTC-1 in winter, UTC+0 in
    // summer): 23:30 on 9 January, 00:30 on 10 January and 00:30 on 10 July.
    server.db.$client
      .prepare(
        `update "book" set "created_at" = case "rowid" % 3
          when 0 then ? when 1 then ? else ? end`,
      )
      .run(
        Date.UTC(2026, 0, 10, 0, 30),
        Date.UTC(2026, 0, 10, 1, 30),
        Date.UTC(2026, 6, 10, 0, 30),
      );
    const db = localCopy();
    await pullInto(db, library.admin.api);
    const { admin, member } = library;

    for (const user of [admin, member]) {
      const { reading } = user.api;
      expect(listHouseholdCurrent(db, user.id)).toEqual(
        await ok(reading.household.current.$get()),
      );
      expect(listHouseholdActivity(db, user.id)).toEqual(
        await allPages((cursor) =>
          ok(reading.household.activity.$get({ query: { cursor, limit } })),
        ),
      );
      // Atlantic/Azores is UTC-1 in winter and UTC+0 in summer.
      const timeZone = "Atlantic/Azores";
      expect(listHouseholdActivity(db, user.id, timeZone)).toEqual(
        await allPages((cursor) =>
          ok(
            reading.household.activity.$get({
              query: { cursor, limit, timeZone },
            }),
          ),
        ),
      );
    }
  });
});

describe("wanted books in an order of their own", () => {
  afterEach(() => void vi.restoreAllMocks());

  test("each phone shows its person's list and the others' wishes like the API", async () => {
    // Books wanted in the same millisecond stand in the order of their random ids.
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now++);
    const server = createTestApp();
    const { admin, addMember } = await signInAdmin(server);
    const mara = await addMember("Mara", "mara@example.com");
    const ben = await addMember("Ben", "ben@example.com");
    const people = [admin, mara, ben];
    const books: string[] = [];
    for (const title of ["Ada", "Emma", "Momo", "Dune", "Quiz", "Zoo"]) {
      const { id } = await ok(
        admin.api.books.$post({
          json: { title, authors: [], wantToRead: true },
        }),
      );
      books.push(id);
    }
    const [ada = "", emma = "", momo = "", dune = "", quiz = "", zoo = ""] =
      books;
    for (const { api } of [mara, ben]) {
      for (const bookId of books) {
        await ok(
          api.reading.books[":bookId"].$put({
            param: { bookId },
            json: { status: "want", date: "2026-12-31" },
          }),
        );
      }
    }
    for (const id of [emma, quiz]) {
      await ok(
        admin.api.books[":id"].copies.$post({ param: { id }, json: {} }),
      );
    }
    const place = (
      by: Api,
      bookId: string,
      json: { before: string } | { after: string },
    ) =>
      ok(
        by.reading.books[":bookId"]["want-place"].$put({
          param: { bookId },
          json,
        }),
      );
    await place(mara.api, ada, { before: zoo });
    await place(mara.api, zoo, { after: momo });
    await place(mara.api, emma, { before: ada });
    await place(ben.api, quiz, { after: ada });
    await place(ben.api, momo, { before: dune });

    const copies = new Map<string, LocalDb>();
    for (const person of people) {
      const db = localCopy();
      await pullInto(db, person.api);
      copies.set(person.id, db);
    }
    const copyOf = ({ id }: { id: string }) => copies.get(id) ?? localCopy();
    for (const person of people) {
      const db = copyOf(person);
      const { reading } = person.api;
      expect(
        listWanted(db, person.id).items.map(({ book }) => book.id),
      ).toEqual(wantedBooks(db, person.id).map(({ bookId }) => bookId));
      for (const reach of ["within", "wishlist"] as const) {
        expect(listWanted(db, person.id, reach), reach).toEqual(
          await allPages((cursor) =>
            ok(reading.want.$get({ query: { reach, cursor, limit } })),
          ),
        );
      }
      expect(nextBooks(db, person.id, zoo)).toEqual(
        await ok(
          reading.books[":bookId"].next.$get({ param: { bookId: zoo } }),
        ),
      );
      const wishlists = await ok(reading.household.wishlists.$get());
      expect(listHouseholdWishlists(db, person.id)).toEqual({
        items: wishlists.items.map(({ user, wishes }) => ({
          user,
          wishes: wishes.map(({ id, book }) => ({ id, book })),
        })),
      });
    }

    const titles = (list: { book: { title: string } }[]) =>
      list.map(({ book }) => book.title);
    const ofMara = (reach: "within" | "wishlist") =>
      titles(listWanted(copyOf(mara), mara.id, reach).items);
    expect(ofMara("wishlist")).toEqual(["Ada", "Dune", "Momo", "Zoo"]);
    expect(ofMara("within")).toEqual(["Emma", "Quiz"]);
    expect(
      nextBooks(copyOf(mara), mara.id, zoo)?.items.map((next) => next.title),
    ).toEqual(["Emma", "Quiz"]);
    expect(
      listHouseholdWishlists(copyOf(admin), admin.id).items.map((list) => [
        list.user.name,
        titles(list.wishes),
      ]),
    ).toEqual([
      ["Ben", ["Zoo", "Momo", "Dune", "Ada"]],
      ["Mara", ["Ada", "Dune", "Momo", "Zoo"]],
    ]);
  });

  test("a book that becomes a wish on this phone goes below the ordered ones until the next sync", async () => {
    const server = createTestApp();
    const { admin, addMember } = await signInAdmin(server);
    const mara = await addMember("Mara", "mara@example.com");
    const ben = await addMember("Ben", "ben@example.com");
    const books: string[] = [];
    for (const title of ["Ada", "Emma", "Momo"]) {
      const owned = title === "Emma" ? { copy: {} } : { wantToRead: true };
      const { id } = await ok(
        admin.api.books.$post({ json: { title, authors: [], ...owned } }),
      );
      books.push(id);
      for (const { api } of [mara, ben]) {
        await ok(
          api.reading.books[":bookId"].$put({
            param: { bookId: id },
            json: { status: "want", date: "2026-12-31" },
          }),
        );
      }
    }
    const [ada = "", emma = "", momo = ""] = books;
    const db = localCopy();
    await ok(
      mara.api.reading.books[":bookId"]["want-place"].$put({
        param: { bookId: ada },
        json: { before: momo },
      }),
    );
    await pullInto(db, admin.api);

    db.delete(copy).where(eq(copy.bookId, emma)).run();

    expect(
      listHouseholdWishlists(db, admin.id).items.map((list) => [
        list.user.name,
        list.wishes.map((wish) => wish.book.title),
      ]),
    ).toEqual([
      ["Ben", ["Momo", "Emma", "Ada"]],
      ["Mara", ["Ada", "Momo", "Emma"]],
    ]);
  });
});

describe("finished books by month", () => {
  test("latest month first, each in the list's order, without empty ones", async () => {
    const server = createTestApp();
    const { admin } = await signInAdmin(server);
    const finished = [
      ["Ada", "2026-03-02"],
      ["Emma", "2026-03-20"],
      ["Momo", "2026-09-01"],
      ["Dune", "2026-12-24"],
      ["Quiz", "2026-12-31"],
      ["Zoo", "2025-12-30"],
    ] as const;
    for (const [title, date] of finished) {
      const { id: bookId } = await ok(
        admin.api.books.$post({ json: { title, authors: [], copy: {} } }),
      );
      await ok(
        admin.api.reading.books[":bookId"].finish.$post({
          param: { bookId },
          json: { date },
        }),
      );
    }
    const db = localCopy();
    await pullInto(db, admin.api);

    const months = finishedByMonth(listFinished(db, admin.id, 2026).items);

    expect(
      months.map(({ month, items }) => [
        month,
        items.map(({ book }) => book.title),
      ]),
    ).toEqual([
      [12, ["Quiz", "Dune"]],
      [9, ["Momo"]],
      [3, ["Emma", "Ada"]],
    ]);
  });
});

describe("reading at the size of a real household", () => {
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
      (db: LocalDb) => listCurrent(db, "user-1"),
      (db: LocalDb) => listWanted(db, "user-1", "within"),
      (db: LocalDb) => listWanted(db, "user-2", "wishlist"),
      (db: LocalDb) => listWanted(db, "user-1"),
      (db: LocalDb) => listFinished(db, "user-1", 2026),
      (db: LocalDb) => listFinished(db, "user-2", "undated"),
      (db: LocalDb) => listAbandoned(db, "user-1"),
      (db: LocalDb) => getMyReading(db, "user-1", "book-3"),
      (db: LocalDb) => householdReading(db, "user-1", "book-3"),
      (db: LocalDb) => nextBooks(db, "user-1", "book-3"),
      (db: LocalDb) => listHouseholdActivity(db, "user-1"),
      (db: LocalDb) => listHouseholdActivity(db, "user-1", "Europe/Berlin"),
      (db: LocalDb) => listHouseholdCurrent(db, "user-1"),
    ];
    for (const query of queries) {
      const many = large(query);
      expect(many.statements).toBe(small(query).statements);
      expect(many.ms).toBeLessThan(250);
    }
  });
});

describe("reading parity with listening time", () => {
  test("lists and a book's reading equal the API's with time entries", async () => {
    const server = createTestApp();
    const library = await buildLibrary(server);
    const added = await addListeningCases(server, library);
    const db = localCopy();
    await pullInto(db, library.admin.api);
    const { admin, member } = library;

    for (const user of [admin, member]) {
      const { reading } = user.api;
      expect(listCurrent(db, user.id)).toEqual(
        await ok(reading.current.$get()),
      );
      for (const year of [2026, "undated"] as const) {
        expect(listFinished(db, user.id, year), String(year)).toEqual(
          await allPages((cursor) =>
            ok(
              reading.finished.$get({
                query: { year: String(year), cursor, limit },
              }),
            ),
          ),
        );
      }
      for (const bookId of Object.values(added)) {
        expect(getMyReading(db, user.id, bookId), bookId).toEqual(
          await ok(reading.books[":bookId"].$get({ param: { bookId } })),
        );
      }
    }
    const items = listCurrent(db, admin.id).items;
    expect(items.find((i) => i.book.id === added.both)).toMatchObject({
      page: 300,
      time: null,
      book: { duration: 36_000_000 },
    });
    expect(getMyReading(db, member.id, added.audio)?.current).toMatchObject({
      page: null,
      time: 7_200_000,
    });
    expect(getMyReading(db, admin.id, added.audio)?.current).toMatchObject({
      page: null,
      time: 36_000_000,
    });
  });
});

describe("reading parity with audiobooks", () => {
  test("the lists name each book's audiobook like the API", async () => {
    const server = createTestApp();
    const library = await buildLibrary(server);
    const { only, withPdf } = await addAudiobooks(server, library);
    const { api } = library.admin;
    for (const [bookId, status] of [
      [only, "reading"],
      [withPdf, "want"],
    ] as const) {
      await ok(
        api.reading.books[":bookId"].$put({
          param: { bookId },
          json: { status, date: "2026-11-01" },
        }),
      );
    }
    const db = localCopy();
    await pullInto(db, api);
    const { id } = library.admin;

    const current = listCurrent(db, id);
    expect(current).toEqual(await ok(api.reading.current.$get()));
    expect(listWanted(db, id, "within")).toEqual(
      await allPages((cursor) =>
        ok(api.reading.want.$get({ query: { reach: "within", cursor } })),
      ),
    );
    const listened = current.items.find((i) => i.book.id === only);
    expect(listened?.book.audiobookFileId).toEqual(expect.any(String));
    expect(
      current.items.find((i) => i.book.id !== only)?.book.audiobookFileId,
    ).toBeNull();
  });
});
