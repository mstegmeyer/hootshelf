import { createTestApp } from "@hootshelf/server/test";
import { describe, expect, test, vi } from "vitest";
import { listContacts } from "./contacts.ts";
import { getBook } from "./library.ts";
import { listLoans } from "./loans.ts";
import {
  finishBook,
  LocalRefusal,
  lendCopy,
  logProgress,
  returnLoan,
  setReadingStatus,
  waitingCount,
  waitingIds,
} from "./queue.ts";
import {
  getMyReading,
  listAbandoned,
  listCurrent,
  listFinished,
} from "./reading.ts";
import { queuedChange } from "./schema.ts";
import { sync } from "./sync.ts";
import { ok, queueHousehold, tablesOf } from "./test/fixture.ts";
import { subscribe } from "./version.ts";

const setup = () => queueHousehold(createTestApp());
type Household = Awaited<ReturnType<typeof setup>>;

/** Makes the changes offline: a run reaches nothing and keeps them. */
async function offline(h: Household) {
  h.net.fault = () => "fail";
  expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
  expect(h.net.reached).toEqual([]);
}

/** Back online: a run leaves the copy equal to the server's, nothing waiting. */
async function expectSynced(h: Household) {
  h.net.fault = () => undefined;
  expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
  expect(tablesOf(h.db)).toEqual(await h.serverTables());
  expect(waitingCount(h.db)).toBe(0);
}

const bookIds = (list: { items: { book: { id: string } }[] }) =>
  list.items.map((item) => item.book.id);

describe("each kind of change", () => {
  const kinds: [string, (h: Household) => void, (h: Household) => void][] = [
    [
      "starting to read",
      (h) =>
        setReadingStatus(h.db, h.actor, {
          bookId: h.books.momo,
          status: "reading",
          date: "2026-11-20",
        }),
      (h) => {
        expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toEqual(
          expect.objectContaining({
            status: "reading",
            startedOn: "2026-11-20",
          }),
        );
        expect(bookIds(listCurrent(h.db, h.admin.id))).toContain(h.books.momo);
      },
    ],
    [
      "abandoning",
      (h) =>
        setReadingStatus(h.db, h.actor, {
          bookId: h.books.dune,
          status: "abandoned",
          date: "2026-11-20",
        }),
      (h) => {
        expect(bookIds(listAbandoned(h.db, h.admin.id))).toEqual([
          h.books.dune,
        ]);
        expect(listCurrent(h.db, h.admin.id).items).toEqual([]);
      },
    ],
    [
      "logging progress",
      (h) =>
        logProgress(h.db, h.actor, {
          bookId: h.books.dune,
          date: "2026-11-20",
          page: 250,
        }),
      (h) =>
        expect(
          getMyReading(h.db, h.admin.id, h.books.dune)?.current?.page,
        ).toBe(250),
    ],
    [
      "finishing the book being read",
      (h) =>
        finishBook(h.db, h.actor, { bookId: h.books.dune, date: "2026-11-21" }),
      (h) => {
        expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
          expect.objectContaining({
            status: "read",
            endedOn: "2026-11-21",
            page: 600,
          }),
        );
        expect(bookIds(listFinished(h.db, h.admin.id, 2026))).toEqual([
          h.books.dune,
        ]);
      },
    ],
    [
      "finishing an unread book without a page count",
      (h) =>
        finishBook(h.db, h.actor, {
          bookId: h.books.momo,
          date: "2026-11-21",
          pageCount: 280,
        }),
      (h) => {
        expect(getBook(h.db, h.books.momo)?.pageCount).toBe(280);
        expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toEqual(
          expect.objectContaining({ status: "read", page: 280 }),
        );
      },
    ],
    [
      "lending to a known person",
      (h) =>
        lendCopy(h.db, h.actor, {
          copyId: h.copies.letters,
          contact: { id: h.lena },
          startedOn: "2026-11-20",
          note: "  With the bookmark ",
        }),
      (h) => {
        const lent = listLoans(h.db, "lent").items;
        expect(lent.find((l) => l.book.id === h.books.letters)).toEqual(
          expect.objectContaining({
            note: "With the bookmark",
            contact: { id: h.lena, name: "Lena" },
          }),
        );
        expect(listContacts(h.db)).toEqual([
          expect.objectContaining({ name: "Lena", lent: 2 }),
        ]);
      },
    ],
    [
      "lending to a new name",
      (h) =>
        lendCopy(h.db, h.actor, {
          copyId: h.copies.momo,
          contact: { name: " Nina " },
          startedOn: "2026-11-20",
        }),
      (h) => {
        expect(listContacts(h.db).map((c) => [c.name, c.lent])).toEqual([
          ["Lena", 1],
          ["Nina", 1],
        ]);
        expect(getBook(h.db, h.books.momo)?.copies[0]?.loan).toEqual({
          contactName: "Nina",
          startedOn: "2026-11-20",
        });
      },
    ],
    [
      "returning",
      (h) =>
        returnLoan(h.db, h.actor, {
          loanId: h.hobbitLoan,
          endedOn: "2026-11-15",
        }),
      (h) => {
        expect(listLoans(h.db, "lent").items).toEqual([]);
        expect(listLoans(h.db, "returned").items).toEqual([
          expect.objectContaining({ id: h.hobbitLoan, endedOn: "2026-11-15" }),
        ]);
      },
    ],
  ];

  test.each(kinds)(
    "%s shows at once and equals the server's copy after a run",
    async (_, change, shows) => {
      const h = await setup();
      change(h);
      await offline(h);
      shows(h);
      expect(waitingCount(h.db)).toBe(1);

      await expectSynced(h);
      shows(h);
    },
  );
});

describe("chains made offline", () => {
  test("starting, two progress entries and finishing one book", async () => {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.momo;
    const readingId = setReadingStatus(db, actor, {
      bookId,
      status: "reading",
      date: "2026-11-10",
    });
    logProgress(db, actor, {
      bookId,
      date: "2026-11-12",
      page: 80,
      pageCount: 300,
    });
    logProgress(db, actor, { bookId, date: "2026-11-15", page: 150 });
    finishBook(db, actor, { bookId, date: "2026-11-20" });
    await offline(h);

    const shown = {
      current: {
        id: readingId,
        status: "read",
        startedOn: "2026-11-10",
        endedOn: "2026-11-20",
        createdAt: expect.any(Number),
        page: 300,
      },
      earlier: [],
      onWishlist: false,
    };
    expect(getMyReading(db, h.admin.id, bookId)).toEqual(shown);
    expect(waitingCount(db)).toBe(4);

    await expectSynced(h);
    expect(getMyReading(db, h.admin.id, bookId)).toEqual(shown);
    const progress = tablesOf(db).reading_progress as { page: number }[];
    expect(progress.map((p) => p.page).sort((a, b) => a - b)).toEqual([
      80, 100, 150, 300,
    ]);
  });

  test("lending a copy and returning it", async () => {
    const h = await setup();
    const loanId = lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-10",
    });
    returnLoan(h.db, h.actor, { loanId, endedOn: "2026-11-12" });
    await offline(h);
    expect(listLoans(h.db, "returned").items.map((l) => l.id)).toContain(
      loanId,
    );

    await expectSynced(h);
    expect(listLoans(h.db, "returned").items[0]).toEqual(
      expect.objectContaining({ id: loanId, endedOn: "2026-11-12" }),
    );
  });

  test("two lends to the same new name make one person", async () => {
    const h = await setup();
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-10",
    });
    lendCopy(h.db, h.actor, {
      copyId: h.copies.momo,
      contact: { name: "nina" },
      startedOn: "2026-11-11",
    });
    await offline(h);
    const nina = () => listContacts(h.db).filter((c) => c.name === "Nina");
    expect(nina()).toEqual([expect.objectContaining({ lent: 2 })]);

    await expectSynced(h);
    expect(nina()).toEqual([expect.objectContaining({ lent: 2 })]);
  });

  test("a lend to the person a waiting lend made up names them", async () => {
    const h = await setup();
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-10",
    });
    const madeUp = listContacts(h.db).find((c) => c.name === "Nina");
    lendCopy(h.db, h.actor, {
      copyId: h.copies.momo,
      contact: { id: madeUp?.id ?? "" },
      startedOn: "2026-11-11",
    });
    const [, second] = h.db.select().from(queuedChange).all();
    expect(second?.body).toEqual(
      expect.objectContaining({ contact: { name: "Nina" } }),
    );

    await expectSynced(h);
    expect(listContacts(h.db).map((c) => [c.name, c.lent])).toEqual([
      ["Lena", 1],
      ["Nina", 2],
    ]);
  });
});

describe("refused on the phone", () => {
  test("what the server would certainly refuse is not queued", async () => {
    const h = await setup();
    const { db, actor, books } = h;
    finishBook(db, actor, { bookId: books.letters, date: "2026-11-01" });
    returnLoan(db, actor, { loanId: h.hobbitLoan, endedOn: "2026-11-02" });
    lendCopy(db, actor, {
      copyId: h.copies.dune,
      contact: { id: h.lena },
      startedOn: "2026-11-20",
    });
    const momoLoan = lendCopy(db, actor, {
      copyId: h.copies.momo,
      contact: { id: h.lena },
      startedOn: "2026-11-20",
    });
    const before = tablesOf(db);

    const refusals: [() => unknown, string][] = [
      [
        () =>
          setReadingStatus(db, actor, {
            bookId: "unknown",
            status: "want",
            date: "2026-11-20",
          }),
        "not_found",
      ],
      [
        () =>
          setReadingStatus(db, actor, {
            bookId: books.letters,
            status: "abandoned",
            date: "2026-11-20",
          }),
        "finished",
      ],
      [
        () =>
          setReadingStatus(db, actor, {
            bookId: books.dune,
            status: "want",
            date: "2026-11-31",
          }),
        "invalid",
      ],
      [
        () =>
          logProgress(db, actor, {
            bookId: books.momo,
            date: "2026-11-20",
            page: 10,
          }),
        "not_reading",
      ],
      [
        () =>
          logProgress(db, actor, {
            bookId: books.dune,
            date: "2026-11-20",
            page: 601,
          }),
        "beyond_last_page",
      ],
      [
        () =>
          logProgress(db, actor, {
            bookId: books.dune,
            date: "2026-11-20",
            page: -1,
          }),
        "invalid",
      ],
      [
        () =>
          lendCopy(db, actor, {
            copyId: h.copies.letters,
            contact: { id: "unknown" },
            startedOn: "2026-11-20",
          }),
        "not_found",
      ],
      [
        () =>
          lendCopy(db, actor, {
            copyId: h.copies.letters,
            contact: { name: "  " },
            startedOn: "2026-11-20",
          }),
        "invalid",
      ],
      [
        () =>
          lendCopy(db, actor, {
            copyId: h.copies.letters,
            contact: { id: h.lena },
            startedOn: "2026-11-20",
            note: "x".repeat(501),
          }),
        "invalid",
      ],
      [
        () =>
          lendCopy(db, actor, {
            copyId: h.copies.dune,
            contact: { name: "Nina" },
            startedOn: "2026-11-20",
          }),
        "copy_lent",
      ],
      [
        () =>
          returnLoan(db, actor, {
            loanId: h.hobbitLoan,
            endedOn: "2026-11-20",
          }),
        "returned",
      ],
      [
        () =>
          returnLoan(db, actor, { loanId: momoLoan, endedOn: "2026-11-19" }),
        "ends_before_start",
      ],
    ];
    for (const [change, code] of refusals) {
      let refused: unknown;
      try {
        change();
      } catch (error) {
        refused = error;
      }
      expect(refused, code).toBeInstanceOf(LocalRefusal);
      expect((refused as LocalRefusal).code, code).toBe(code);
    }
    expect(waitingCount(db)).toBe(4);
    expect(tablesOf(db)).toEqual(before);
  });
});

describe("what screens need", () => {
  test("marks what waits to be sent until it is sent", async () => {
    const h = await setup();
    const started = setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    const progress = logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });
    const lent = lendCopy(h.db, h.actor, {
      copyId: h.copies.letters,
      contact: { id: h.lena },
      startedOn: "2026-11-20",
    });
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-20" });
    const duneReading = getMyReading(h.db, h.admin.id, h.books.dune)?.current;

    expect(waitingIds(h.db)).toEqual({
      readings: new Set([started, duneReading?.id]),
      progress: new Set([progress]),
      loans: new Set([lent, h.hobbitLoan]),
    });
    await expectSynced(h);
    expect(waitingIds(h.db)).toEqual({
      readings: new Set(),
      progress: new Set(),
      loans: new Set(),
    });
  });

  test("tells subscribers once per queued change, and not for a refused one", async () => {
    const h = await setup();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(() =>
      logProgress(h.db, h.actor, {
        bookId: h.books.momo,
        date: "2026-11-20",
        page: 1,
      }),
    ).toThrow(LocalRefusal);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  test("a status the user already has changes nothing on the server", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.dune,
      status: "reading",
      date: "2026-11-20",
    });
    await expectSynced(h);
    expect(
      await ok(
        h.admin.api.reading.books[":bookId"].$get({
          param: { bookId: h.books.dune },
        }),
      ),
    ).toEqual(
      expect.objectContaining({
        current: expect.objectContaining({ startedOn: "2026-11-01" }),
      }),
    );
  });
});
