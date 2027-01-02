import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";
import { listContacts } from "./contacts.ts";
import { getBook, listLibrary } from "./library.ts";
import { listLoans } from "./loans.ts";
import {
  correctReadingStatus,
  deleteLoan,
  editLoan,
  finishAgain,
  finishBook,
  forgetLend,
  isRemovableEntry,
  LocalRefusal,
  lendCopy,
  logPageReached,
  logProgress,
  logTimeReached,
  moveCopies,
  moveWanted,
  removeBooks,
  removeProgress,
  reopenBook,
  reopenLoan,
  returnLoan,
  setReadingStatus,
  setReview,
  undoFinishBook,
  undoLend,
} from "./queue.ts";
import { listRefused, waitingCount, waitingIds } from "./queue-list.ts";
import { reapplyWaiting, takeForSending } from "./queue-send.ts";
import { asChange } from "./queue-types.ts";
import {
  getMyReading,
  householdReading,
  listAbandoned,
  listCurrent,
  listFinished,
} from "./reading.ts";
import { book, copy, loan, queuedChange, series } from "./schema.ts";
import { copiesAt } from "./shelves.ts";
import { sync } from "./sync.ts";
import {
  addAudiobooks,
  addPdf,
  ok,
  pullInto,
  queueHousehold,
  tablesOf,
} from "./test/fixture.ts";
import {
  expectSynced,
  type Household,
  setup,
  setupWanting,
} from "./test/queue-setup.ts";
import { getToAdd, keepToAdd } from "./to-add.ts";
import { subscribe } from "./version.ts";

/** Makes the changes offline: a run reaches nothing and keeps them. */
async function offline(h: Household) {
  h.net.fault = () => "fail";
  expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
  expect(h.net.reached).toEqual([]);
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
      "logging a time, which gives the book its length",
      (h) =>
        logProgress(h.db, h.actor, {
          bookId: h.books.dune,
          date: "2026-11-20",
          time: 3_600_000,
          duration: 36_000_000,
        }),
      (h) => {
        expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
          expect.objectContaining({ page: null, time: 3_600_000 }),
        );
        expect(getBook(h.db, h.books.dune)?.duration).toBe(36_000_000);
      },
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

describe("another status after clearing one", () => {
  const today = "2026-11-20";
  const start = "2026-11-01";
  const cases = [
    { from: "want", to: "reading", started: null, startedOn: today },
    { from: "want", to: "abandoned", started: null, startedOn: null },
    { from: "reading", to: "want", started: start, startedOn: start },
    { from: "reading", to: "abandoned", started: start, startedOn: start },
    { from: "read", to: "want", started: start, startedOn: start },
    { from: "read", to: "reading", started: start, startedOn: start },
    { from: "read", to: "abandoned", started: start, startedOn: start },
    { from: "read", to: "want", started: null, startedOn: null },
    { from: "read", to: "reading", started: null, startedOn: today },
    { from: "read", to: "abandoned", started: null, startedOn: null },
    { from: "abandoned", to: "want", started: start, startedOn: start },
    { from: "abandoned", to: "reading", started: start, startedOn: start },
    { from: "abandoned", to: "want", started: null, startedOn: null },
    { from: "abandoned", to: "reading", started: null, startedOn: today },
  ] as const;

  test.each(cases)(
    "turns the read-through from $from, started $started, into $to",
    async ({ from, to, started, startedOn }) => {
      const h = await setup();
      // Dune is being read since the start, Momo has no status yet.
      const bookId = started ? h.books.dune : h.books.momo;
      const current = () => getMyReading(h.db, h.admin.id, bookId);
      if (from === "read") {
        finishBook(h.db, h.actor, { bookId, date: today });
      } else if (from !== current()?.current?.status) {
        setReadingStatus(h.db, h.actor, { bookId, status: from, date: today });
      }
      await expectSynced(h);
      const before = current()?.current;
      expect(before).toMatchObject({ status: from, startedOn: started });
      h.net.fault = () => "fail";

      correctReadingStatus(h.db, h.actor, { bookId, status: to, date: today });
      const corrected = {
        current: { id: before?.id, status: to, startedOn },
        earlier: [],
      };
      expect(current()).toMatchObject(corrected);
      await expectSynced(h);
      expect(current()).toMatchObject(corrected);
      expect(listRefused(h.db)).toEqual([]);
    },
  );

  test("keeps the rating of a book that is read on, also without its start", async () => {
    const h = await setup();
    const bookId = h.books.momo;
    const readingId = finishBook(h.db, h.actor, { bookId, date: today });
    setReview(h.db, h.actor, { bookId, readingId, rating: 4 });
    correctReadingStatus(h.db, h.actor, {
      bookId,
      status: "reading",
      date: today,
    });
    finishBook(h.db, h.actor, { bookId, date: today });
    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, bookId)?.current).toMatchObject({
      status: "read",
      startedOn: today,
      rating: 4,
    });
  });
});

describe("undoing a finish", () => {
  const reachedQueued = (h: Household) =>
    h.net.reached.filter(
      (r) =>
        !r.endsWith("/api/v1/instance") && !r.endsWith("/api/v1/sync/pull"),
    );
  const readingTables = (h: Household) => {
    const { reading, reading_progress, book } = tablesOf(h.db);
    return { reading, reading_progress, book };
  };
  const queued = (h: Household) =>
    h.db
      .select({
        seq: queuedChange.seq,
        kind: queuedChange.kind,
        dependsOn: queuedChange.dependsOn,
        intent: queuedChange.intent,
      })
      .from(queuedChange)
      .all();

  test("while the finish waits forgets it, and the copy is as before", async () => {
    const h = await setup();
    const before = readingTables(h);
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-21",
    });
    await offline(h);
    expect(
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.dune,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("discarded");
    expect(waitingCount(h.db)).toBe(0);
    expect(readingTables(h)).toEqual(before);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "reading", endedOn: null, page: 100 }),
    );

    await expectSynced(h);
    expect(reachedQueued(h)).toEqual([]);
  });

  test("of a book with no status before takes the read-through and the page count away", async () => {
    const h = await setup();
    const before = readingTables(h);
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.momo,
      date: "2026-11-21",
      pageCount: 280,
    });
    expect(
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.momo,
        readingId,
        undo: { kind: "clear" },
      }),
    ).toBe("discarded");
    expect(readingTables(h)).toEqual(before);
    expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toBeNull();

    await expectSynced(h);
    expect(reachedQueued(h)).toEqual([]);
  });

  test("keeps the changes queued after the finish", async () => {
    const h = await setup();
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-21",
    });
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-21" });
    undoFinishBook(h.db, h.actor, {
      bookId: h.books.dune,
      readingId,
      undo: { kind: "reopen", status: "reading" },
    });
    expect(queued(h).map((c) => c.kind)).toEqual(["return"]);
    expect(listLoans(h.db, "returned").items.map((l) => l.id)).toEqual([
      h.hobbitLoan,
    ]);
    await expectSynced(h);
  });

  test("a book not finished yet is being read again, and undone, finished", async () => {
    const h = await setup();
    finishBook(h.db, h.actor, { bookId: h.books.dune, date: "2026-11-21" });
    await expectSynced(h);
    h.net.fault = () => "fail";

    const current = () => getMyReading(h.db, h.admin.id, h.books.dune)?.current;
    reopenBook(h.db, h.actor, { bookId: h.books.dune });
    expect(current()).toEqual(
      expect.objectContaining({ status: "reading", endedOn: null }),
    );
    expect(() => reopenBook(h.db, h.actor, { bookId: h.books.dune })).toThrow(
      new LocalRefusal("not_finished"),
    );
    finishBook(h.db, h.actor, { bookId: h.books.dune, date: "2026-11-21" });
    await expectSynced(h);
    expect(current()).toEqual(
      expect.objectContaining({ status: "read", endedOn: "2026-11-21" }),
    );
  });

  test("after the finish was sent queues a reopen that the server makes the same", async () => {
    const h = await setup();
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-21",
    });
    await expectSynced(h);
    expect(
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.dune,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("queued");
    expect(queued(h)).toEqual([
      {
        seq: expect.any(Number),
        kind: "reopen",
        dependsOn: null,
        intent: {
          bookId: h.books.dune,
          status: "reading",
          ifCurrent: { id: readingId, status: "read" },
        },
      },
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "reading", endedOn: null, page: 100 }),
    );
    expect(waitingIds(h.db).readings).toEqual(new Set([readingId]));
    const shown = readingTables(h);

    await expectSynced(h);
    expect(readingTables(h)).toEqual(shown);
    expect(reachedQueued(h)).toEqual([
      `POST /api/v1/reading/books/${h.books.dune}/finish`,
      `POST /api/v1/reading/books/${h.books.dune}/reopen`,
    ]);
  });

  test("while the finish is being sent builds a reopen on it", async () => {
    const h = await setup();
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-21",
    });
    const [finish] = h.db.select().from(queuedChange).all().map(asChange);
    if (!finish) throw new Error("The finish is not queued");
    takeForSending(h.db, finish, 1);
    expect(
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.dune,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("queued");
    expect(queued(h).map((c) => [c.kind, c.dependsOn])).toEqual([
      ["finish", null],
      ["reopen", finish?.seq],
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "reading", page: 100 }),
    );
    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "reading", page: 100 }),
    );
  });

  test("after a finish was tried and its answer was lost queues a reopen on it", async () => {
    const h = await setup();
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-21",
    });
    h.net.fault = (req) =>
      req.url.endsWith(`/reading/books/${h.books.dune}/finish`)
        ? "drop"
        : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    const [finish] = h.db.select().from(queuedChange).all().map(asChange);
    expect(finish).toMatchObject({
      kind: "finish",
      attempts: 1,
      sending: false,
    });

    expect(
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.dune,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("queued");
    expect(queued(h).map((c) => [c.kind, c.dependsOn])).toEqual([
      ["finish", null],
      ["reopen", finish?.seq],
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "reading", endedOn: null, page: 100 }),
    );

    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "reading", endedOn: null, page: 100 }),
    );
  });

  test("of a read-through a tried finish made needs the server", async () => {
    const h = await setup();
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.momo,
      date: "2026-11-21",
    });
    h.net.fault = (req) =>
      req.url.endsWith(`/reading/books/${h.books.momo}/finish`)
        ? "drop"
        : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    const [finish] = h.db.select().from(queuedChange).all().map(asChange);
    expect(finish).toMatchObject({
      kind: "finish",
      attempts: 1,
      sending: false,
    });

    expect(
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.momo,
        readingId,
        undo: { kind: "clear" },
      }),
    ).toBe("needs-server");
    expect(waitingCount(h.db)).toBe(1);
    expect(queued(h).map((c) => c.kind)).toEqual(["finish"]);
  });

  test("of a read-through the sent finish made needs the server", async () => {
    const h = await setup();
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.momo,
      date: "2026-11-21",
    });
    await expectSynced(h);
    expect(
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.momo,
        readingId,
        undo: { kind: "clear" },
      }),
    ).toBe("needs-server");
    expect(waitingCount(h.db)).toBe(0);
  });

  test("of a book no longer read is refused", async () => {
    const h = await setup();
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-21",
    });
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.dune,
      status: "reading",
      date: "2026-11-22",
    });
    const undo = () =>
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.dune,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      });
    expect(undo).toThrow(new LocalRefusal("not_finished"));
    expect(waitingCount(h.db)).toBe(2);
  });
});

describe("the moment of a finished book", () => {
  const length = 75_600_000;
  const mine = (h: Household) =>
    getMyReading(h.db, h.admin.id, h.books.dune)?.current;
  /** Dune in print and as audiobook, finished by ear: its one entry is a time. */
  const listened = async () => {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.dune;
    removeProgress(db, actor, {
      bookId,
      progressId: mine(h)?.entries[0]?.id ?? "",
    });
    logProgress(db, actor, {
      bookId,
      date: "2026-11-10",
      time: length,
      duration: length,
    });
    const readingId = finishBook(db, actor, { bookId, date: "2026-11-10" });
    return { h, db, actor, bookId, readingId };
  };
  const finished = (date: string) =>
    expect.objectContaining({
      status: "read",
      endedOn: date,
      page: null,
      time: length,
    });

  test("keeps the hours when it is not finished yet and then undone", async () => {
    const { h, db, actor, bookId } = await listened();
    reopenBook(db, actor, { bookId });
    finishAgain(db, actor, { bookId, endedOn: "2026-11-10", time: length });
    expect(mine(h)).toEqual(finished("2026-11-10"));
    await expectSynced(h);
    expect(mine(h)).toEqual(finished("2026-11-10"));
  });

  test("keeps the hours when it gets another day", async () => {
    const { h, db, actor, bookId } = await listened();
    finishBook(db, actor, { bookId, date: "2026-11-09" });
    expect(mine(h)).toEqual(
      expect.objectContaining({ endedOn: "2026-11-09", time: length }),
    );
    expect(mine(h)?.entries.map((entry) => entry.page)).not.toContain(600);
    await expectSynced(h);
    expect(mine(h)?.entries.map((entry) => entry.page)).not.toContain(600);
  });

  test("keeps the hours when the day is forgotten and then set again", async () => {
    const { h, db, actor, bookId } = await listened();
    finishBook(db, actor, { bookId, date: null });
    finishBook(db, actor, { bookId, date: "2026-11-11" });
    expect(mine(h)).toEqual(finished("2026-11-11"));
    await expectSynced(h);
    expect(mine(h)).toEqual(finished("2026-11-11"));
  });

  test("finished again without a time ends on the last page", async () => {
    const h = await setup();
    const bookId = h.books.dune;
    finishBook(h.db, h.actor, { bookId, date: "2026-11-10" });
    reopenBook(h.db, h.actor, { bookId });
    finishAgain(h.db, h.actor, { bookId, endedOn: "2026-11-10", time: null });
    expect(mine(h)).toEqual(expect.objectContaining({ page: 600, time: null }));
  });

  test("finished again with the day unknown logs nothing", async () => {
    const { h, db, actor, bookId } = await listened();
    reopenBook(db, actor, { bookId });
    const entries = mine(h)?.entries.length;
    finishAgain(db, actor, { bookId, endedOn: null, time: length });
    expect(mine(h)?.endedOn).toBeNull();
    expect(mine(h)?.entries).toHaveLength(entries ?? -1);
  });

  test("with its reviews and another day is forgotten as a whole", async () => {
    const h = await setup();
    const bookId = h.books.dune;
    const tables = () => {
      const { reading, reading_progress, book } = tablesOf(h.db);
      return { reading, reading_progress, book };
    };
    const before = tables();
    const readingId = finishBook(h.db, h.actor, { bookId, date: "2026-11-10" });
    setReview(h.db, h.actor, { bookId, readingId, rating: 4 });
    setReview(h.db, h.actor, { bookId, readingId, note: "Sand." });
    finishBook(h.db, h.actor, { bookId, date: "2026-11-09" });
    setReview(h.db, h.actor, { bookId, readingId, rating: 5 });
    expect(
      undoFinishBook(h.db, h.actor, {
        bookId,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("discarded");
    expect(waitingCount(h.db)).toBe(0);
    expect(tables()).toEqual(before);
  });

  test("with the day unknown keeps no day and no final entry", async () => {
    const h = await setup();
    const bookId = h.books.dune;
    finishBook(h.db, h.actor, { bookId, date: "2026-11-10" });
    finishBook(h.db, h.actor, { bookId, date: null });
    expect(mine(h)).toEqual(
      expect.objectContaining({ status: "read", endedOn: null, page: 100 }),
    );
    await expectSynced(h);
    expect(mine(h)?.page).toBe(100);
  });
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
        rating: null,
        note: null,
        format: "print",
        page: 300,
        time: null,
        // The final entry's id is the phone's until the pull brings the
        // server's.
        entries: [
          { date: "2026-11-20", page: 300 },
          { date: "2026-11-15", page: 150 },
          { date: "2026-11-12", page: 80 },
        ].map((entry) =>
          expect.objectContaining({ ...entry, id: expect.any(String) }),
        ),
      },
      earlier: [],
      onWishlist: false,
      borrowedFrom: null,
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

  test("lending until a due day and editing the loan offline", async () => {
    const h = await setup();
    const loanId = lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-10",
      dueOn: "2026-11-30",
    });
    editLoan(h.db, h.actor, {
      loanId,
      contact: { name: "Olga" },
      startedOn: "2026-11-09",
      dueOn: "2026-12-15",
      note: "Signed",
    });
    const loan = () =>
      listLoans(h.db, "lent").items.find((item) => item.id === loanId);
    const edited = expect.objectContaining({
      startedOn: "2026-11-09",
      dueOn: "2026-12-15",
      note: "Signed",
      contact: expect.objectContaining({ name: "Olga" }),
    });
    await offline(h);
    expect(loan()).toEqual(edited);
    const [lend, edit] = h.db.select().from(queuedChange).all();
    expect(edit?.dependsOn).toBe(lend?.seq);

    await expectSynced(h);
    expect(loan()).toEqual(edited);

    editLoan(h.db, h.actor, { loanId, dueOn: null, note: null });
    await expectSynced(h);
    expect(loan()).toEqual(
      expect.objectContaining({ dueOn: null, note: null }),
    );
  });

  test("a changed due day is sent alone, so another's note stays, and the last one wins", async () => {
    const h = await setup();
    await ok(
      h.admin.api.loans[":id"].$patch({
        param: { id: h.hobbitLoan },
        json: { note: "Ben's" },
      }),
    );
    editLoan(h.db, h.actor, { loanId: h.hobbitLoan, dueOn: "2026-12-01" });
    editLoan(h.db, h.actor, { loanId: h.hobbitLoan, dueOn: "2026-12-08" });
    await expectSynced(h);
    expect(
      listLoans(h.db, "lent").items.find((l) => l.id === h.hobbitLoan),
    ).toEqual(expect.objectContaining({ dueOn: "2026-12-08", note: "Ben's" }));
  });

  test("a due day before the start is refused on the phone", async () => {
    const h = await setup();
    expect(() =>
      lendCopy(h.db, h.actor, {
        copyId: h.copies.dune,
        contact: { name: "Nina" },
        startedOn: "2026-11-10",
        dueOn: "2026-11-09",
      }),
    ).toThrow(new LocalRefusal("due_before_start"));
    expect(() =>
      editLoan(h.db, h.actor, {
        loanId: h.hobbitLoan,
        dueOn: "2026-10-31",
      }),
    ).toThrow(new LocalRefusal("due_before_start"));
    expect(waitingCount(h.db)).toBe(0);
  });

  test("editing a returned loan keeps it returned", async () => {
    const h = await setup();
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-15" });
    editLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-14" });
    await expectSynced(h);
    expect(listLoans(h.db, "returned").items[0]).toEqual(
      expect.objectContaining({ id: h.hobbitLoan, endedOn: "2026-11-14" }),
    );
  });

  test("a returned loan is reopened, unless its copy was lent out again", async () => {
    const h = await setup();
    const open = () =>
      listLoans(h.db, "lent").items.some((item) => item.id === h.hobbitLoan);
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-15" });
    expect(open()).toBe(false);
    reopenLoan(h.db, h.actor, { loanId: h.hobbitLoan });
    expect(open()).toBe(true);
    await expectSynced(h);
    expect(open()).toBe(true);

    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-16" });
    const hobbitCopy = h.db
      .select({ copyId: loan.copyId })
      .from(loan)
      .where(eq(loan.id, h.hobbitLoan))
      .get()?.copyId;
    lendCopy(h.db, h.actor, {
      copyId: hobbitCopy ?? "",
      contact: { name: "Nina" },
      startedOn: "2026-11-17",
    });
    expect(() => reopenLoan(h.db, h.actor, { loanId: h.hobbitLoan })).toThrow(
      new LocalRefusal("copy_lent"),
    );
  });

  const openLoan = (h: Household) =>
    listLoans(h.db, "lent").items.find((item) => item.id === h.hobbitLoan);

  test("a return taken back before it was sent leaves nothing to send", async () => {
    const h = await setup();
    const before = tablesOf(h.db);
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-15" });
    expect(waitingCount(h.db)).toBe(1);
    reopenLoan(h.db, h.actor, { loanId: h.hobbitLoan });
    expect(waitingCount(h.db)).toBe(0);
    expect(tablesOf(h.db)).toEqual(before);
    await expectSynced(h);
    expect(openLoan(h)).toBeDefined();
  });

  test("a return taken back while it is sent, or after it was tried, is reopened on the server", async () => {
    for (const attempt of ["sending", "tried"]) {
      const h = await setup();
      returnLoan(h.db, h.actor, {
        loanId: h.hobbitLoan,
        endedOn: "2026-11-15",
      });
      if (attempt === "tried") {
        h.net.fault = (request) =>
          request.url.endsWith("/return") ? "drop" : undefined;
        await sync(h.db, h.server);
      } else {
        const row = h.db.select().from(queuedChange).get();
        if (row) takeForSending(h.db, asChange(row), Date.now());
      }
      reopenLoan(h.db, h.actor, { loanId: h.hobbitLoan });
      expect(waitingCount(h.db), attempt).toBe(2);
      await expectSynced(h);
      expect(openLoan(h), attempt).toBeDefined();
    }
  });

  test("a lend that builds on a return keeps it", async () => {
    const h = await setup();
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-15" });
    const again = lendCopy(h.db, h.actor, {
      copyId: h.copies.hobbit,
      contact: { name: "Nina" },
      startedOn: "2026-11-16",
    });
    returnLoan(h.db, h.actor, { loanId: again, endedOn: "2026-11-17" });
    reopenLoan(h.db, h.actor, { loanId: h.hobbitLoan });
    expect(waitingCount(h.db)).toBe(4);
    await expectSynced(h);
    expect(openLoan(h)).toBeDefined();
  });

  test("a loan returned elsewhere meanwhile stays returned when one's own return is taken back", async () => {
    const h = await setup();
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-15" });
    await ok(
      h.member.api.loans[":id"].return.$post({
        param: { id: h.hobbitLoan },
        json: { endedOn: "2026-11-14" },
      }),
    );
    // A pull that came although the return still waits behind something held.
    await pullInto(h.db, h.admin.api);
    expect(() =>
      reopenLoan(h.db, h.actor, {
        loanId: h.hobbitLoan,
        endedOn: "2026-11-15",
      }),
    ).toThrow(expect.objectContaining({ code: "returned" }));
    expect(waitingCount(h.db)).toBe(0);
    expect(openLoan(h)).toBeUndefined();
    await expectSynced(h);
    expect(openLoan(h)).toBeUndefined();
  });

  /** Another member sets a due day on the web and corrects the person. */
  const correctedElsewhere = (h: Household) =>
    ok(
      h.member.api.loans[":id"].$patch({
        param: { id: h.hobbitLoan },
        json: { contact: { name: "Tom" }, dueOn: "2026-12-24" },
      }),
    );

  test("a note added to a loan keeps the person and the due day corrected elsewhere", async () => {
    const h = await setup();
    editLoan(h.db, h.actor, {
      loanId: h.hobbitLoan,
      note: "With the bookmark",
    });
    await correctedElsewhere(h);

    await expectSynced(h);
    expect(listLoans(h.db, "lent").items).toEqual([
      expect.objectContaining({
        id: h.hobbitLoan,
        contact: expect.objectContaining({ name: "Tom" }),
        dueOn: "2026-12-24",
        note: "With the bookmark",
      }),
    ]);
  });

  test("taking a return back keeps the person and the due day corrected elsewhere", async () => {
    const h = await setup();
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-20" });
    await expectSynced(h);
    reopenLoan(h.db, h.actor, { loanId: h.hobbitLoan });
    await correctedElsewhere(h);

    await expectSynced(h);
    expect(listLoans(h.db, "lent").items).toEqual([
      expect.objectContaining({
        id: h.hobbitLoan,
        contact: expect.objectContaining({ name: "Tom" }),
        dueOn: "2026-12-24",
      }),
    ]);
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
      contact: { name: "Nína" },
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
    expect(second?.intent).toEqual(
      expect.objectContaining({ contact: { name: "Nina" } }),
    );

    await expectSynced(h);
    expect(listContacts(h.db).map((c) => [c.name, c.lent])).toEqual([
      ["Lena", 1],
      ["Nina", 2],
    ]);
  });
});

describe("what a change builds on", () => {
  const dependsOn = (h: Household) =>
    h.db
      .select({
        seq: queuedChange.seq,
        kind: queuedChange.kind,
        dependsOn: queuedChange.dependsOn,
      })
      .from(queuedChange)
      .all();

  test("is the waiting status or finish of the book, or the lend of the loan", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    logProgress(h.db, h.actor, {
      bookId: h.books.momo,
      date: "2026-11-20",
      page: 10,
      pageCount: 300,
    });
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });
    finishBook(h.db, h.actor, { bookId: h.books.momo, date: "2026-11-21" });
    const loanId = lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
    });
    returnLoan(h.db, h.actor, { loanId, endedOn: "2026-11-21" });
    returnLoan(h.db, h.actor, {
      loanId: h.hobbitLoan,
      endedOn: "2026-11-21",
    });
    lendCopy(h.db, h.actor, {
      copyId: h.copies.hobbit,
      contact: { id: h.lena },
      startedOn: "2026-11-22",
    });
    const [status, , , finish, lend, , hobbitReturn] = dependsOn(h);
    expect(dependsOn(h)).toEqual([
      { seq: status?.seq, kind: "status", dependsOn: null },
      { seq: expect.any(Number), kind: "progress", dependsOn: status?.seq },
      { seq: expect.any(Number), kind: "progress", dependsOn: null },
      { seq: finish?.seq, kind: "finish", dependsOn: status?.seq },
      { seq: lend?.seq, kind: "lend", dependsOn: null },
      { seq: expect.any(Number), kind: "return", dependsOn: lend?.seq },
      { seq: hobbitReturn?.seq, kind: "return", dependsOn: null },
      { seq: expect.any(Number), kind: "lend", dependsOn: hobbitReturn?.seq },
    ]);
    await expectSynced(h);
  });

  test("is kept as a name for a person a waiting lend made up, on the To add list too", async () => {
    const h = await setup();
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-10",
    });
    const nina = listContacts(h.db).find((c) => c.name === "Nina")?.id ?? "";
    const borrowed = (contact: { id: string }) =>
      getToAdd(
        h.db,
        keepToAdd(h.db, {
          isbn13: "9780140328721",
          destination: { kind: "borrowed", contact, borrowedOn: "2026-11-11" },
          scannedAt: 1,
        }),
      )?.destination;
    expect(borrowed({ id: nina })).toEqual(
      expect.objectContaining({ contact: { name: "Nina" } }),
    );
    expect(borrowed({ id: h.lena })).toEqual(
      expect.objectContaining({ contact: { id: h.lena } }),
    );
  });
});

describe("the last page of the book", () => {
  const queued = (h: Household) =>
    h.db
      .select({
        seq: queuedChange.seq,
        kind: queuedChange.kind,
        tables: queuedChange.tables,
        dependsOn: queuedChange.dependsOn,
      })
      .from(queuedChange)
      .all();

  test("a page above it is refused and the page count stays", async () => {
    const h = await setup();
    const before = tablesOf(h.db);
    expect(() =>
      logProgress(h.db, h.actor, {
        bookId: h.books.dune,
        date: "2026-11-20",
        page: 720,
      }),
    ).toThrow(expect.objectContaining({ code: "beyond_last_page" }));
    expect(getBook(h.db, h.books.dune)?.pageCount).toBe(600);
    expect(tablesOf(h.db)).toEqual(before);
    expect(waitingCount(h.db)).toBe(0);
  });

  test("finishes the book, offline and on the server", async () => {
    const h = await setup();
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 600,
    });
    await offline(h);
    const finished = expect.objectContaining({
      status: "read",
      startedOn: "2026-11-01",
      endedOn: "2026-11-20",
      page: 600,
    });
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      finished,
    );
    expect(bookIds(listFinished(h.db, h.admin.id, 2026))).toEqual([
      h.books.dune,
    ]);
    expect(queued(h)).toEqual([
      expect.objectContaining({
        kind: "progress",
        tables: ["readingProgress", "reading"],
      }),
    ]);

    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      finished,
    );
  });

  test("undoing the finish builds on the entry and takes it back", async () => {
    const h = await setup();
    const readingId = getMyReading(h.db, h.admin.id, h.books.dune)?.current
      ?.id as string;
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 600,
    });
    expect(
      undoFinishBook(h.db, h.actor, {
        bookId: h.books.dune,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("queued");
    const [progress, reopen] = queued(h);
    expect(reopen).toEqual(
      expect.objectContaining({ kind: "reopen", dependsOn: progress?.seq }),
    );
    const reading = expect.objectContaining({
      status: "reading",
      endedOn: null,
      page: 100,
    });
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      reading,
    );

    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      reading,
    );
  });

  test("dated before the start, it is refused", async () => {
    const h = await setup();
    expect(() =>
      logProgress(h.db, h.actor, {
        bookId: h.books.dune,
        date: "2026-10-30",
        page: 600,
      }),
    ).toThrow(expect.objectContaining({ code: "ends_before_start" }));
    expect(waitingCount(h.db)).toBe(0);
  });

  test("reached in the reader, it does not finish the book", async () => {
    const h = await setup();
    logPageReached(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 600,
    });
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "reading", page: 600 }),
    );
    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "reading", page: 600 }),
    );
  });

  test("a page count queued by an earlier app version still applies and sends", async () => {
    const h = await setup();
    h.db
      .insert(queuedChange)
      .values({
        kind: "pageCount",
        intent: { bookId: h.books.dune, pageCount: 720 },
        tables: ["book"],
        refs: { bookId: h.books.dune, title: "Dune" },
        userId: h.admin.id,
        state: "waiting",
        queuedAt: Date.now(),
        attempts: 0,
        failures: 0,
        sending: false,
      })
      .run();
    reapplyWaiting(h.db);
    expect(getBook(h.db, h.books.dune)?.pageCount).toBe(720);
    await expectSynced(h);
    expect(getBook(h.db, h.books.dune)?.pageCount).toBe(720);
  });
});

describe("removing books", () => {
  const libraryIds = (h: Household) =>
    listLibrary(h.db, h.admin.id).items.map((item) => item.id);
  const queued = (h: Household) =>
    h.db
      .select({
        seq: queuedChange.seq,
        kind: queuedChange.kind,
        dependsOn: queuedChange.dependsOn,
      })
      .from(queuedChange)
      .all();

  test("several in one step: a book nobody read is deleted, one in a reading history stays there", async () => {
    const h = await setup();
    removeBooks(h.db, h.actor, {
      bookIds: [h.books.letters, h.books.dune, h.books.letters],
    });
    await offline(h);
    // Letters had nothing but its copy; Dune is being read.
    expect(getBook(h.db, h.books.letters)).toBeNull();
    expect(getBook(h.db, h.books.dune)?.copies).toEqual([]);
    expect(libraryIds(h)).not.toContain(h.books.dune);
    expect(libraryIds(h)).not.toContain(h.books.letters);
    expect(bookIds(listCurrent(h.db, h.admin.id))).toEqual([h.books.dune]);
    expect(queued(h)).toEqual([
      { seq: expect.any(Number), kind: "remove", dependsOn: null },
    ]);
    // Nothing of the change counts as waiting on screens' rows.
    expect(waitingIds(h.db)).toEqual({
      readings: new Set(),
      progress: new Set(),
      loans: new Set(),
      copies: new Set(),
    });

    await expectSynced(h);
    expect(h.net.reached).toContain("POST /api/v1/books/remove");
    expect(getBook(h.db, h.books.letters)).toBeNull();
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current?.page).toBe(
      100,
    );
  });

  test("a book with an audiobook and a PDF goes with its files", async () => {
    const server = createTestApp();
    const h = await queueHousehold(server);
    const added = await addAudiobooks(server, h);
    await pullInto(h.db, h.admin.api);
    removeBooks(h.db, h.actor, { bookIds: Object.values(added) });
    await offline(h);
    for (const bookId of Object.values(added)) {
      expect(getBook(h.db, bookId)).toBeNull();
    }
    const rows = tablesOf(h.db);
    expect(rows.book_file).toEqual([]);
    expect(rows.audio_track).toEqual([]);
    expect(rows.audio_chapter).toEqual([]);
    await expectSynced(h);
  });

  test("a lent copy refuses the whole removal on the phone; a waiting return frees it", async () => {
    const h = await setup();
    const before = tablesOf(h.db);
    expect(() =>
      removeBooks(h.db, h.actor, {
        bookIds: [h.books.letters, h.books.hobbit],
      }),
    ).toThrow(expect.objectContaining({ code: "copy_lent" }));
    expect(() =>
      removeBooks(h.db, h.actor, { bookIds: ["no-such-book"] }),
    ).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(() => removeBooks(h.db, h.actor, { bookIds: [] })).toThrow(
      LocalRefusal,
    );
    expect(tablesOf(h.db)).toEqual(before);
    expect(waitingCount(h.db)).toBe(0);

    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-15" });
    removeBooks(h.db, h.actor, { bookIds: [h.books.hobbit] });
    const [returned, removed] = queued(h);
    expect(removed).toEqual({
      seq: expect.any(Number),
      kind: "remove",
      dependsOn: returned?.seq,
    });
    await offline(h);
    // Lent to Lena, so it stays in the loan history.
    expect(getBook(h.db, h.books.hobbit)?.copies).toEqual([]);
    expect(listLoans(h.db, "returned").items).toEqual([
      expect.objectContaining({ id: h.hobbitLoan }),
    ]);
    await expectSynced(h);
  });

  test("removing the only book of a series takes the series with it", async () => {
    const h = await setup();
    const named = () =>
      h.db.select().from(series).where(eq(series.id, "alone"));
    h.db
      .insert(series)
      .values({ id: "alone", name: "Alone", foldedName: "alone", createdAt: 0 })
      .run();
    h.db
      .update(book)
      .set({ seriesId: "alone" })
      .where(eq(book.id, h.books.letters))
      .run();

    removeBooks(h.db, h.actor, { bookIds: [h.books.letters] });

    expect(named().all()).toEqual([]);
  });

  test("a later change of a book kept in the histories still reaches the server", async () => {
    const h = await setup();
    removeBooks(h.db, h.actor, { bookIds: [h.books.dune] });
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 300,
    });
    // Letters is gone, so nothing more can be done with it.
    removeBooks(h.db, h.actor, { bookIds: [h.books.letters] });
    expect(() =>
      setReadingStatus(h.db, h.actor, {
        bookId: h.books.letters,
        status: "want",
        date: "2026-11-20",
      }),
    ).toThrow(expect.objectContaining({ code: "not_found" }));
    await offline(h);
    reapplyWaiting(h.db);
    expect(getBook(h.db, h.books.letters)).toBeNull();
    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current?.page).toBe(
      300,
    );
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
          logProgress(db, actor, {
            bookId: books.dune,
            date: "2026-11-20",
            time: 36_000_001,
            duration: 36_000_000,
          }),
        "beyond_end",
      ],
      [
        () =>
          logProgress(db, actor, {
            bookId: books.dune,
            date: "2026-11-20",
            time: 5,
          }),
        "invalid",
      ],
      [
        () =>
          logProgress(db, actor, {
            bookId: books.dune,
            date: "2026-11-20",
            time: -1,
            duration: 36_000_000,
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
      [
        () => finishBook(db, actor, { bookId: books.dune, date: "2026-10-31" }),
        "ends_before_start",
      ],
      [
        () =>
          setReadingStatus(db, actor, {
            bookId: books.dune,
            status: "abandoned",
            date: "2026-10-31",
          }),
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

  test("refuses a finish or abandon date before the start date, matching the server, and accepts the same day", async () => {
    const h = await setup();
    const { db, actor, books } = h;
    // Dune started on 2026-11-01 in the fixture.
    const before = tablesOf(db);
    const localCode = (change: () => unknown) => {
      try {
        change();
        return null;
      } catch (error) {
        expect(error).toBeInstanceOf(LocalRefusal);
        return (error as LocalRefusal).code;
      }
    };

    const errorCodeOf = async (res: Response) => {
      expect(res.status).toBe(400);
      return ((await res.json()) as { error: { code: string } }).error.code;
    };

    const earlyFinish = await h.admin.api.reading.books[":bookId"].finish.$post(
      {
        param: { bookId: books.dune },
        json: { date: "2026-10-31" },
      },
    );
    expect(
      localCode(() =>
        finishBook(db, actor, { bookId: books.dune, date: "2026-10-31" }),
      ),
    ).toBe(await errorCodeOf(earlyFinish));

    const earlyAbandon = await h.admin.api.reading.books[":bookId"].$put({
      param: { bookId: books.dune },
      json: { status: "abandoned", date: "2026-10-31" },
    });
    expect(
      localCode(() =>
        setReadingStatus(db, actor, {
          bookId: books.dune,
          status: "abandoned",
          date: "2026-10-31",
        }),
      ),
    ).toBe(await errorCodeOf(earlyAbandon));

    expect(waitingCount(db)).toBe(0);
    expect(tablesOf(db)).toEqual(before);

    // Same day is accepted for both finish and abandon.
    setReadingStatus(db, actor, {
      bookId: books.momo,
      status: "reading",
      date: "2026-11-10",
    });
    setReadingStatus(db, actor, {
      bookId: books.momo,
      status: "abandoned",
      date: "2026-11-10",
    });
    finishBook(db, actor, { bookId: books.dune, date: "2026-11-01" });
    // Changing a finished book's date to before its start is still refused;
    // forgetting the finish date is allowed.
    expect(
      localCode(() =>
        finishBook(db, actor, { bookId: books.dune, date: "2026-10-31" }),
      ),
    ).toBe("ends_before_start");
    finishBook(db, actor, { bookId: books.dune, date: null });

    await expectSynced(h);
  });

  test("refuses a day in the future like the server, and accepts tomorrow in UTC+14", async () => {
    const h = await setup();
    const { db, actor, books } = h;
    const before = tablesOf(db);
    const refusedCode = (change: () => unknown) => {
      try {
        change();
      } catch (error) {
        expect(error).toBeInstanceOf(LocalRefusal);
        return (error as LocalRefusal).code;
      }
      return null;
    };
    const future = "2099-01-01";

    const res = await h.admin.api.reading.books[":bookId"].progress.$post({
      param: { bookId: books.dune },
      json: { date: future, page: 10 },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: "day_in_future" },
    });
    expect(
      refusedCode(() =>
        logProgress(db, actor, { bookId: books.dune, date: future, page: 10 }),
      ),
    ).toBe("day_in_future");
    expect(
      refusedCode(() =>
        finishBook(db, actor, { bookId: books.dune, date: future }),
      ),
    ).toBe("day_in_future");
    expect(
      refusedCode(() =>
        setReadingStatus(db, actor, {
          bookId: books.dune,
          status: "abandoned",
          date: future,
        }),
      ),
    ).toBe("day_in_future");
    expect(
      logPageReached(db, actor, {
        bookId: books.dune,
        date: future,
        page: 10,
      }),
    ).toBeNull();
    expect(tablesOf(db)).toEqual(before);

    // The earliest time zone is a day ahead of UTC.
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expect(
      refusedCode(() =>
        finishBook(db, actor, {
          bookId: books.dune,
          date: tomorrow.slice(0, 10),
        }),
      ),
    ).toBeNull();
  });
});

describe("listening time", () => {
  const listened = (h: Household, time: number, date = "2026-11-20") =>
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date,
      time,
      duration: 36_000_000,
    });

  test("logging a time and finishing ends the read-through at the book's length", async () => {
    const h = await setup();
    const { db, actor } = h;
    setReadingStatus(db, actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-10",
    });
    logProgress(db, actor, {
      bookId: h.books.momo,
      date: "2026-11-12",
      time: 3_600_000,
      duration: 36_000_000,
    });
    finishBook(db, actor, { bookId: h.books.momo, date: "2026-11-20" });
    await offline(h);
    const shown = {
      current: expect.objectContaining({
        status: "read",
        page: null,
        time: 36_000_000,
      }),
      earlier: [],
      onWishlist: false,
      borrowedFrom: null,
    };
    expect(getMyReading(db, h.admin.id, h.books.momo)).toEqual(shown);

    await expectSynced(h);
    expect(getMyReading(db, h.admin.id, h.books.momo)).toEqual(shown);
    const entries = tablesOf(db).reading_progress as {
      date: string;
      page: number | null;
      time: number | null;
    }[];
    expect(
      entries
        .filter((entry) => entry.date !== "2026-11-02")
        .map(({ date, page, time }) => [date, page, time])
        .sort(),
    ).toEqual([
      ["2026-11-12", null, 3_600_000],
      ["2026-11-20", null, 36_000_000],
    ]);
  });

  test("a change queued before the update, with a page and no time, still applies and sends", async () => {
    const h = await setup();
    const readingId = getMyReading(h.db, h.admin.id, h.books.dune)?.current?.id;
    const entryId = crypto.randomUUID();
    h.db
      .insert(queuedChange)
      .values({
        kind: "progress",
        intent: {
          bookId: h.books.dune,
          date: "2026-11-20",
          page: 150,
          id: entryId,
          readingId,
        },
        tables: ["readingProgress"],
        refs: {
          bookId: h.books.dune,
          title: "Dune",
          readingId,
          progressId: entryId,
        },
        userId: h.admin.id,
        state: "waiting",
        queuedAt: Date.now(),
        attempts: 0,
        failures: 0,
        sending: false,
      })
      .run();
    reapplyWaiting(h.db);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ page: 150, time: null }),
    );
    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ page: 150, time: null }),
    );
  });

  test("a time the server finds beyond the book's shortened length is listed as not sent", async () => {
    const h = await setup();
    listened(h, 20_000_000);
    await offline(h);
    await ok(
      h.admin.api.books[":id"].$patch({
        param: { id: h.books.dune },
        json: { duration: 10_000_000 },
      }),
    );
    h.net.fault = () => undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({
        kind: "progress",
        page: null,
        time: 20_000_000,
        error: expect.objectContaining({ code: "beyond_end" }),
      }),
    ]);
    expect(getBook(h.db, h.books.dune)?.duration).toBe(10_000_000);
  });

  test("a time reached while a page is open in the reader does not count as a page", async () => {
    const h = await setup();
    listened(h, 28_800_000);
    const reached = (page: number) =>
      logPageReached(h.db, h.actor, {
        bookId: h.books.dune,
        date: "2026-11-20",
        page,
      });
    expect(reached(470)).toBe(null);
    expect(waitingCount(h.db)).toBe(1);
    const id = reached(510);
    expect(id).not.toBe(null);
    expect(waitingCount(h.db)).toBe(2);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ page: 510, time: null }),
    );
    expect(reached(520)).toBe(id);
    await expectSynced(h);
  });
});

describe("what screens need", () => {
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

describe("pages reached in the reader", () => {
  const reached = (
    h: Household,
    page: number,
    date = "2026-11-20",
    bookId = h.books.dune,
  ) => logPageReached(h.db, h.actor, { bookId, date, page });
  const queuedPages = (h: Household) =>
    h.db
      .select()
      .from(queuedChange)
      .all()
      .map((change) => (change.intent as { page: number }).page);
  const loggedPages = (h: Household) =>
    (tablesOf(h.db).reading_progress as { date: string; page: number }[])
      .map(({ date, page }) => `${date}:${page}`)
      .sort();
  const otherDevice = (h: Household, date: string, page: number) =>
    ok(
      h.admin.api.reading.books[":bookId"].progress.$post({
        param: { bookId: h.books.dune },
        json: { date, page },
      }),
    );

  test("raises one waiting entry per day instead of queuing every page", async () => {
    const h = await setup();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    const id = reached(h, 120);
    expect([reached(h, 121), reached(h, 125)]).toEqual([id, id]);
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
    await offline(h);
    expect(
      h.db
        .select()
        .from(queuedChange)
        .all()
        .map((change) => change.intent),
    ).toEqual([
      {
        bookId: h.books.dune,
        date: "2026-11-20",
        page: 125,
        id,
        readingId: getMyReading(h.db, h.admin.id, h.books.dune)?.current?.id,
        automatic: true,
      },
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current?.page).toBe(
      125,
    );

    await expectSynced(h);
    expect(loggedPages(h)).toEqual(["2026-11-02:100", "2026-11-20:125"]);
  });

  test("gives a book without a page count the PDF's with its first entry, and keeps one already there", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-15",
    });
    const pdfPage = (bookId: string, page: number) =>
      logPageReached(h.db, h.actor, {
        bookId,
        date: "2026-11-20",
        page,
        pageCount: 44,
      });

    const first = pdfPage(h.books.momo, 12);
    expect(first).not.toBe(null);
    expect(getBook(h.db, h.books.momo)?.pageCount).toBe(44);
    expect(pdfPage(h.books.momo, 15)).toBe(first);
    expect(pdfPage(h.books.momo, 45)).toBe(null);
    expect(pdfPage(h.books.dune, 550)).not.toBe(null);
    expect(getBook(h.db, h.books.dune)?.pageCount).toBe(600);

    await offline(h);
    expect(
      h.db
        .select()
        .from(queuedChange)
        .all()
        .filter((change) => change.kind === "progress")
        .map((change) => [change.intent, change.tables]),
    ).toEqual([
      [
        expect.objectContaining({ page: 15, pageCount: 44, automatic: true }),
        ["readingProgress", "book"],
      ],
      [
        expect.not.objectContaining({ pageCount: expect.anything() }),
        ["readingProgress"],
      ],
    ]);
    await expectSynced(h);
    expect(getBook(h.db, h.books.momo)?.pageCount).toBe(44);
  });

  test("raises the day's entry again after it was sent", async () => {
    const h = await setup();
    const id = reached(h, 120);
    await expectSynced(h);
    expect(reached(h, 130)).toBe(id);
    expect(waitingCount(h.db)).toBe(1);
    await expectSynced(h);
    expect(loggedPages(h)).toEqual(["2026-11-02:100", "2026-11-20:130"]);
  });

  test("logs nothing when going back or staying", async () => {
    const h = await setup();
    reached(h, 130);
    expect([reached(h, 130), reached(h, 125), reached(h, 99)]).toEqual([
      null,
      null,
      null,
    ]);
    expect(queuedPages(h)).toEqual([130]);
  });

  test("starts a new entry on a new day and never writes the day before", async () => {
    const h = await setup();
    const first = reached(h, 120, "2026-11-20");
    expect(reached(h, 140, "2026-11-21")).not.toBe(first);
    expect(reached(h, 150, "2026-11-20")).toBe(null);
    await expectSynced(h);
    expect(loggedPages(h)).toEqual([
      "2026-11-02:100",
      "2026-11-20:120",
      "2026-11-21:140",
    ]);
  });

  test("logs nothing unless the book is being read and has a page count", async () => {
    const h = await setup();
    expect(reached(h, 10, "2026-11-20", h.books.momo)).toBe(null);
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    expect(reached(h, 10, "2026-11-20", h.books.momo)).toBe(null);
    expect(reached(h, 601)).toBe(null);
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.dune,
      status: "abandoned",
      date: "2026-11-20",
    });
    expect(reached(h, 300)).toBe(null);
    expect(waitingCount(h.db)).toBe(2);
  });

  test("is not blocked by entries of an earlier read-through", async () => {
    const h = await setup();
    finishBook(h.db, h.actor, { bookId: h.books.dune, date: "2026-11-21" });
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.dune,
      status: "reading",
      date: "2026-11-22",
    });
    expect(reached(h, 50, "2026-11-23")).not.toBe(null);
    await expectSynced(h);
    expect(loggedPages(h)).toContain("2026-11-23:50");
  });

  test("logs nothing after the read-through was finished elsewhere", async () => {
    const h = await setup();
    await ok(
      h.admin.api.reading.books[":bookId"].finish.$post({
        param: { bookId: h.books.dune },
        json: { date: "2026-11-19" },
      }),
    );
    await expectSynced(h);
    expect(reached(h, 300)).toBe(null);
  });

  test("does not lower a higher page another device logged", async () => {
    const h = await setup();
    reached(h, 120);
    await expectSynced(h);
    await otherDevice(h, "2026-11-20", 200);
    expect(reached(h, 150)).not.toBe(null);
    await expectSynced(h);
    expect(loggedPages(h)).toEqual([
      "2026-11-02:100",
      "2026-11-20:120",
      "2026-11-20:200",
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current?.page).toBe(
      200,
    );
    expect(reached(h, 180)).toBe(null);
  });

  test("does not log a day before another device's later entry", async () => {
    const h = await setup();
    reached(h, 120, "2026-11-20");
    await offline(h);
    await otherDevice(h, "2026-11-21", 110);
    await expectSynced(h);
    expect(loggedPages(h)).toEqual(["2026-11-02:100", "2026-11-21:110"]);
  });

  test("sends a raise made while the entry is being sent afterwards", async () => {
    const h = await setup();
    const id = reached(h, 120);
    let raised: string | null | undefined;
    h.net.fault = (request) => {
      if (raised === undefined && request.url.endsWith("/progress")) {
        raised = reached(h, 130);
      }
      return undefined;
    };
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(raised).toBe(id);
    expect(waitingCount(h.db)).toBe(0);
    await expectSynced(h);
    expect(loggedPages(h)).toEqual(["2026-11-02:100", "2026-11-20:130"]);
  });

  test("keeps one change for the entry when a raise came while sending it failed", async () => {
    const h = await setup();
    const id = reached(h, 120);
    let raised: string | null | undefined;
    h.net.fault = (request) => {
      if (raised !== undefined || !request.url.endsWith("/progress")) {
        return undefined;
      }
      raised = reached(h, 130);
      return 503;
    };
    expect(await sync(h.db, h.server)).toEqual({ status: "held" });
    expect(raised).toBe(id);
    const rows = () =>
      h.db
        .select()
        .from(queuedChange)
        .all()
        .map(({ intent, attempts, sending }) => ({
          page: (intent as { page: number }).page,
          attempts,
          sending,
        }));
    expect(rows()).toEqual([{ page: 130, attempts: 1, sending: false }]);

    // No run is sending it now, so a further raise rewrites it.
    expect(reached(h, 140)).toBe(id);
    expect(rows()).toEqual([{ page: 140, attempts: 1, sending: false }]);
    h.db.update(queuedChange).set({ lastAttemptAt: 0 }).run();
    await expectSynced(h);
    expect(loggedPages(h)).toEqual(["2026-11-02:100", "2026-11-20:140"]);
  });

  test("keeps one change for the entry when a raise came while the network failed", async () => {
    const h = await setup();
    reached(h, 120);
    h.net.fault = (request) => {
      if (!request.url.endsWith("/progress")) return undefined;
      reached(h, 135);
      return "fail";
    };
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(queuedPages(h)).toEqual([135]);
    await expectSynced(h);
    expect(loggedPages(h)).toEqual(["2026-11-02:100", "2026-11-20:135"]);
  });

  test("drops an automatic entry the server refuses, unlike one made by hand", async () => {
    const h = await setup();
    reached(h, 120);
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 130,
    });
    await offline(h);
    await ok(
      h.admin.api.reading.books[":bookId"].$delete({
        param: { bookId: h.books.dune },
        query: {},
      }),
    );
    h.net.fault = () => undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({ kind: "progress", page: 130 }),
    ]);
    expect(waitingCount(h.db)).toBe(0);
  });

  test("drops an automatic entry beyond a page count lowered elsewhere", async () => {
    const h = await setup();
    reached(h, 550);
    await offline(h);
    await ok(
      h.admin.api.books[":id"].$patch({
        param: { id: h.books.dune },
        json: { pageCount: 500 },
      }),
    );
    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
  });
});

describe("finishing a book with an audiobook", () => {
  test("writes the server's final entry: the length for an audiobook-only book, the pages with an e-book", async () => {
    const server = createTestApp();
    const h = await queueHousehold(server);
    const added = await addAudiobooks(server, h);
    await pullInto(h.db, h.admin.api);
    for (const bookId of Object.values(added)) {
      finishBook(h.db, h.actor, { bookId, date: "2026-11-20" });
    }
    await offline(h);
    const finalEntry = (bookId: string) => {
      const entries = tablesOf(h.db).reading_progress as {
        reading_id: string;
        page: number | null;
        time: number | null;
      }[];
      const readingId = getMyReading(h.db, h.admin.id, bookId)?.current?.id;
      return entries.find((e) => e.reading_id === readingId);
    };
    const length = getBook(h.db, added.only)?.duration;
    expect(length).toBeGreaterThan(0);
    expect(finalEntry(added.only)).toMatchObject({ page: null, time: length });
    expect(finalEntry(added.withPdf)).toMatchObject({ page: 200, time: null });

    await expectSynced(h);
  });
});

describe("time listened in the player", () => {
  async function listening() {
    const server = createTestApp();
    const h = await queueHousehold(server);
    const { only } = await addAudiobooks(server, h);
    await pullInto(h.db, h.admin.api);
    const length = getBook(h.db, only)?.duration ?? 0;
    expect(length).toBeGreaterThan(10);
    setReadingStatus(h.db, h.actor, {
      bookId: only,
      status: "reading",
      date: "2026-11-20",
    });
    const heard = (time: number, date = "2026-11-20") =>
      logTimeReached(h.db, h.actor, { bookId: only, date, time });
    const queuedTimes = () =>
      h.db
        .select()
        .from(queuedChange)
        .all()
        .filter((change) => change.kind === "progress")
        .map((change) => (change.intent as { time?: number }).time);
    return { ...h, only, length, heard, queuedTimes };
  }

  test("raises one waiting entry per day, marked automatic, and tells no one", async () => {
    const h = await listening();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    const first = Math.floor(h.length * 0.2);
    const id = h.heard(first);
    expect(id).not.toBe(null);
    expect(h.heard(first + 5)).toBe(id);
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
    const second = Math.floor(h.length * 0.5);
    expect(h.heard(second)).toBe(id);
    expect(h.queuedTimes().slice(-1)).toEqual([second]);
    const change = h.db
      .select()
      .from(queuedChange)
      .all()
      .find((c) => c.kind === "progress");
    expect(change?.intent).toMatchObject({
      date: "2026-11-20",
      time: second,
      id,
      automatic: true,
    });
    expect(change?.refs).toMatchObject({ progressId: id, automatic: true });
    expect(
      h.db
        .select()
        .from(queuedChange)
        .all()
        .filter((c) => c.kind === "progress"),
    ).toHaveLength(1);

    await expectSynced(h);
  });

  test("changes nothing when it is not further than the day before", async () => {
    const h = await listening();
    const at = Math.floor(h.length * 0.5);
    h.heard(at);
    expect([h.heard(at), h.heard(at - 1), h.heard(1)]).toEqual([
      null,
      null,
      null,
    ]);
    expect(h.queuedTimes()).toEqual([at]);
  });

  test("queues a new entry while the waiting one is being sent", async () => {
    const h = await listening();
    const first = h.heard(Math.floor(h.length * 0.2));
    h.db
      .update(queuedChange)
      .set({ attempts: 1, sending: true })
      .where(eq(queuedChange.kind, "progress"))
      .run();
    const further = h.heard(Math.floor(h.length * 0.4));
    expect(further).toBe(first);
    expect(h.queuedTimes()).toHaveLength(2);
  });

  test("starts a new entry on a new day and never writes the day before", async () => {
    const h = await listening();
    const first = h.heard(Math.floor(h.length * 0.2), "2026-11-20");
    expect(h.heard(Math.floor(h.length * 0.4), "2026-11-21")).not.toBe(first);
    expect(h.heard(Math.floor(h.length * 0.6), "2026-11-20")).toBe(null);
  });

  test("logs nothing for a book that is not being read, or has no length", async () => {
    const h = await listening();
    setReadingStatus(h.db, h.actor, {
      bookId: h.only,
      status: "abandoned",
      date: "2026-11-20",
    });
    expect(h.heard(Math.floor(h.length * 0.2))).toBe(null);
    expect(
      logTimeReached(h.db, h.actor, {
        bookId: h.books.dune,
        date: "2026-11-20",
        time: 1000,
      }),
    ).toBe(null);
    expect(
      logTimeReached(h.db, h.actor, {
        bookId: "nothing",
        date: "2026-11-20",
        time: 1000,
      }),
    ).toBe(null);
    expect(h.queuedTimes()).toEqual([]);
  });

  test("caps a time beyond the length at the length", async () => {
    const h = await listening();
    expect(h.heard(h.length + 5000)).not.toBe(null);
    expect(h.queuedTimes()).toEqual([h.length]);
    expect(h.heard(h.length + 9000)).toBe(null);
  });

  test("logs nothing for an invalid date", async () => {
    const h = await listening();
    expect(h.heard(1000, "2026-13-40")).toBe(null);
  });
});

describe("rating and a note", () => {
  test("a review made offline on a book finished offline shows and is sent after it", async () => {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.momo;
    const readingId = finishBook(db, actor, { bookId, date: "2026-11-20" });
    setReview(db, actor, {
      bookId,
      readingId,
      rating: 4,
      note: "  Worth a second read  ",
    });
    await offline(h);

    const shown = (rating: number | null, note: string | null) =>
      expect(getMyReading(db, h.admin.id, bookId)?.current).toMatchObject({
        status: "read",
        rating,
        note,
      });
    shown(4, "Worth a second read");
    expect(waitingCount(db)).toBe(2);

    await expectSynced(h);
    shown(4, "Worth a second read");

    setReview(db, actor, { bookId, readingId, rating: null, note: "   " });
    await expectSynced(h);
    shown(null, null);
  });

  test("a rating keeps a note written elsewhere that the phone has not seen", async () => {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.momo;
    const readingId = finishBook(db, actor, { bookId, date: "2026-11-20" });
    await expectSynced(h);
    // The web writes a note the phone has not pulled when it rates.
    await ok(
      h.admin.api.reading.books[":bookId"].review.$put({
        param: { bookId },
        json: { note: "From the web" },
      }),
    );
    setReview(db, actor, { bookId, readingId, rating: 4 });
    expect(getMyReading(db, h.admin.id, bookId)?.current?.note).toBeNull();

    await expectSynced(h);
    expect(getMyReading(db, h.admin.id, bookId)?.current).toMatchObject({
      rating: 4,
      note: "From the web",
    });

    setReview(db, actor, { bookId, readingId, note: "From the phone" });
    expect(getMyReading(db, h.admin.id, bookId)?.current).toMatchObject({
      rating: 4,
      note: "From the phone",
    });
    await expectSynced(h);
  });

  test("an earlier read-through is changed alone, stars and note as one item", async () => {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.momo;
    const first = finishBook(db, actor, { bookId, date: "2025-03-01" });
    setReadingStatus(db, actor, {
      bookId,
      status: "reading",
      date: "2026-11-01",
    });
    finishBook(db, actor, { bookId, date: "2026-11-20" });
    await expectSynced(h);

    setReview(db, actor, { bookId, readingId: first, rating: 2 });
    setReview(db, actor, { bookId, readingId: first, note: "Slow" });

    expect(waitingCount(db)).toBe(1);
    expect(getMyReading(db, h.admin.id, bookId)).toMatchObject({
      current: { rating: null, note: null },
      earlier: [{ id: first, rating: 2, note: "Slow" }],
    });
    await expectSynced(h);
    expect(getMyReading(db, h.admin.id, bookId)?.earlier).toMatchObject([
      { id: first, rating: 2, note: "Slow" },
    ]);
  });

  test("undoing a finish made offline forgets the reviews built on it", async () => {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.momo;
    const before = tablesOf(db);
    const readingId = finishBook(db, actor, { bookId, date: "2026-11-20" });
    setReview(db, actor, { bookId, readingId, rating: 4 });
    setReview(db, actor, { bookId, readingId, note: "Short" });
    await offline(h);
    expect(
      undoFinishBook(db, actor, { bookId, readingId, undo: { kind: "clear" } }),
    ).toBe("discarded");
    expect(waitingCount(db)).toBe(0);
    expect(tablesOf(db)).toEqual(before);
    await expectSynced(h);
  });

  test("undoing a finish of a book being read takes the review away too", async () => {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.dune;
    const readingId = finishBook(db, actor, { bookId, date: "2026-11-21" });
    setReview(db, actor, { bookId, readingId, rating: 2, note: "Hm" });
    expect(
      undoFinishBook(db, actor, {
        bookId,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("discarded");
    expect(getMyReading(db, h.admin.id, bookId)?.current).toMatchObject({
      status: "reading",
      rating: null,
      note: null,
    });
    await expectSynced(h);
  });

  /** A book marked as read too early: read again, with the review it got. */
  async function setupReopened() {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.momo;
    const readingId = setReadingStatus(db, actor, {
      bookId,
      status: "reading",
      date: "2026-11-10",
    });
    finishBook(db, actor, { bookId, date: "2026-11-20" });
    await expectSynced(h);
    setReview(db, actor, { bookId, readingId, rating: 5, note: "Lovely" });
    await expectSynced(h);
    undoFinishBook(db, actor, {
      bookId,
      readingId,
      undo: { kind: "reopen", status: "reading" },
    });
    const current = () => getMyReading(db, h.admin.id, bookId)?.current;
    return { ...h, bookId, readingId, current };
  }
  const lovely = { rating: 5, note: "Lovely" };
  const hidden = { status: "reading", rating: null, note: null };

  test("a reopen keeps the review out of sight until the book is finished", async () => {
    const h = await setupReopened();
    const { db, actor, bookId, current } = h;
    const outOfSight = () => {
      expect(current()).toMatchObject(hidden);
      expect(householdReading(db, "somebody else", bookId)).toMatchObject({
        items: [hidden],
      });
      const { items } = listCurrent(db, h.admin.id);
      expect(items.find((item) => item.book.id === bookId)).toMatchObject({
        rating: null,
        note: null,
      });
    };
    outOfSight();
    await expectSynced(h);
    outOfSight();

    finishBook(db, actor, { bookId, date: "2026-11-24" });
    expect(current()).toMatchObject({ status: "read", ...lovely });
    await expectSynced(h);
    expect(current()).toMatchObject({ status: "read", ...lovely });
  });

  test("a book wanted again forgets the review", async () => {
    const h = await setupReopened();
    const { db, actor, bookId, readingId, current } = h;
    finishBook(db, actor, { bookId, date: "2026-11-24" });
    await expectSynced(h);
    undoFinishBook(db, actor, {
      bookId,
      readingId,
      undo: { kind: "reopen", status: "want" },
    });
    await expectSynced(h);
    finishBook(db, actor, { bookId, date: "2026-11-25" });
    expect(current()).toMatchObject({ rating: null, note: null });
    await expectSynced(h);
  });

  test("every way between reading, want and abandoned keeps the review", async () => {
    const h = await setupReopened();
    const { db, actor, bookId, current } = h;
    const go = async (
      status: "want" | "reading" | "abandoned",
      review: object,
    ) => {
      setReadingStatus(db, actor, { bookId, status, date: "2026-11-24" });
      expect(current()).toMatchObject({ status, ...review });
      await expectSynced(h);
      expect(current()).toMatchObject({ status, ...review });
    };
    const none = { rating: null, note: null };
    await go("abandoned", lovely);
    await go("reading", none);
    await go("want", none);
    await go("reading", none);
    await go("abandoned", lovely);
  });

  test("removing the final entry keeps the review", async () => {
    const h = await setupReopened();
    const { db, actor, bookId, current } = h;
    const log = () =>
      logProgress(db, actor, {
        bookId,
        date: "2026-11-24",
        page: 304,
        pageCount: 304,
      });
    const progressId = log();
    await expectSynced(h);
    removeProgress(db, actor, { bookId, progressId });
    expect(current()).toMatchObject(hidden);
    await expectSynced(h);
    log();
    expect(current()).toMatchObject({ status: "read", ...lovely });
    await expectSynced(h);
  });

  test("a finish taken back before it is sent gives the kept review back", async () => {
    const h = await setupReopened();
    const { db, actor, bookId, readingId, current } = h;
    await expectSynced(h);
    const before = tablesOf(db);

    finishBook(db, actor, { bookId, date: "2026-11-24" });
    setReview(db, actor, { bookId, readingId, rating: 1, note: "Hm" });
    expect(
      undoFinishBook(db, actor, {
        bookId,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("discarded");
    expect(tablesOf(db)).toEqual(before);

    const progressId = logProgress(db, actor, {
      bookId,
      date: "2026-11-24",
      page: 304,
      pageCount: 304,
    });
    expect(current()).toMatchObject({ status: "read", ...lovely });
    removeProgress(db, actor, { bookId, progressId });
    expect(waitingCount(db)).toBe(0);
    expect(tablesOf(db)).toEqual(before);
    await expectSynced(h);
  });

  test("what the server would certainly refuse is not queued", async () => {
    const h = await setup();
    const { db, actor } = h;
    const bookId = h.books.momo;
    const readingId = setReadingStatus(db, actor, {
      bookId,
      status: "reading",
      date: "2026-11-10",
    });
    const refuses = (code: string, change: () => unknown) => {
      expect(change).toThrow(expect.objectContaining({ code }));
    };
    refuses("not_finished", () =>
      setReview(db, actor, { bookId, readingId, rating: 3, note: null }),
    );
    finishBook(db, actor, { bookId, date: "2026-11-20" });
    refuses("invalid", () =>
      setReview(db, actor, { bookId, readingId, rating: 6, note: null }),
    );
    refuses("invalid", () =>
      setReview(db, actor, {
        bookId,
        readingId,
        rating: 3,
        note: "x".repeat(2001),
      }),
    );
    refuses("not_found", () =>
      setReview(db, actor, {
        bookId,
        readingId: "other",
        rating: 3,
        note: null,
      }),
    );
    expect(waitingCount(db)).toBe(2);
  });
});

describe("removing a progress entry", () => {
  const current = (h: Household) =>
    getMyReading(h.db, h.admin.id, h.books.dune)?.current;
  const entryOn = (h: Household, page: number) =>
    current(h)?.entries.find((entry) => entry.page === page)?.id ?? "";
  const remove = (h: Household, page: number) =>
    removeProgress(h.db, h.actor, {
      bookId: h.books.dune,
      progressId: entryOn(h, page),
    });
  const kinds = (h: Household) =>
    h.db
      .select({ kind: queuedChange.kind, dependsOn: queuedChange.dependsOn })
      .from(queuedChange)
      .all();

  test("the server has is queued, and the page follows the entry before", async () => {
    const h = await setup();
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 520,
    });
    await expectSynced(h);
    expect(current(h)?.page).toBe(520);

    expect(remove(h, 520)).toBe("queued");
    h.net.reached.length = 0;
    await offline(h);
    expect(current(h)).toEqual(
      expect.objectContaining({ status: "reading", page: 100 }),
    );
    expect(current(h)?.entries.map((entry) => entry.page)).toEqual([100]);
    expect(waitingCount(h.db)).toBe(1);

    await expectSynced(h);
    expect(current(h)?.page).toBe(100);
  });

  test("still waiting in the queue drops the change and sends nothing", async () => {
    const h = await setup();
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 520,
    });
    expect(remove(h, 520)).toBe("dropped");
    expect(waitingCount(h.db)).toBe(0);
    expect(current(h)?.page).toBe(100);
    await expectSynced(h);
    expect(h.net.reached.some((url) => url.includes("/progress"))).toBe(false);
  });

  test("just logged leaves the copy and the queue as they were, by page and by time", async () => {
    const server = createTestApp();
    const h = await queueHousehold(server);
    const { only } = await addAudiobooks(server, h);
    await pullInto(h.db, h.admin.api);
    setReadingStatus(h.db, h.actor, {
      bookId: only,
      status: "reading",
      date: "2026-11-20",
    });
    await expectSynced(h);
    const before = tablesOf(h.db);
    for (const entry of [
      { bookId: h.books.dune, page: 520 },
      { bookId: only, time: 5 },
    ]) {
      const progressId = logProgress(h.db, h.actor, {
        ...entry,
        date: "2026-11-20",
      });
      expect(tablesOf(h.db)).not.toEqual(before);
      removeProgress(h.db, h.actor, { bookId: entry.bookId, progressId });
      expect(tablesOf(h.db)).toEqual(before);
      expect(waitingCount(h.db)).toBe(0);
    }
  });

  test("the reader logged today goes with its waiting change, and reading on starts a new one", async () => {
    const h = await setup();
    logPageReached(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 120,
    });
    expect(remove(h, 120)).toBe("dropped");
    expect(waitingCount(h.db)).toBe(0);
    const id = logPageReached(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 110,
    });
    expect(id).not.toBeNull();
    expect(current(h)?.page).toBe(110);
    await expectSynced(h);
    expect(current(h)?.page).toBe(110);
  });

  test("a raise of an entry the server has is sent before its removal", async () => {
    const h = await setup();
    const reached = (page: number) =>
      logPageReached(h.db, h.actor, {
        bookId: h.books.dune,
        date: "2026-11-20",
        page,
      });
    reached(120);
    await expectSynced(h);
    reached(140);
    expect(remove(h, 140)).toBe("queued");
    const [raise, removal] = kinds(h);
    expect(raise?.kind).toBe("progress");
    expect(removal?.kind).toBe("removeProgress");
    expect(current(h)?.page).toBe(100);

    await expectSynced(h);
    expect(current(h)?.entries.map((entry) => entry.page)).toEqual([100]);
  });

  test("tried and maybe received is queued as a removal sent after it", async () => {
    const h = await setup();
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 520,
    });
    // The answer was lost: the server has the entry, the phone does not know.
    h.net.fault = (request) =>
      request.url.endsWith("/progress") ? "fail" : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(remove(h, 520)).toBe("queued");
    expect(kinds(h).map((change) => change.kind)).toEqual([
      "progress",
      "removeProgress",
    ]);

    await expectSynced(h);
    expect(current(h)?.page).toBe(100);
  });

  test("the last page reads the book again, waiting or sent", async () => {
    for (const sent of [false, true]) {
      const h = await setup();
      logProgress(h.db, h.actor, {
        bookId: h.books.dune,
        date: "2026-11-20",
        page: 600,
      });
      if (sent) await expectSynced(h);
      expect(current(h)?.status).toBe("read");
      expect(remove(h, 600)).toBe(sent ? "queued" : "dropped");
      const reading = expect.objectContaining({
        status: "reading",
        endedOn: null,
        page: 100,
      });
      expect(current(h)).toEqual(reading);
      await expectSynced(h);
      expect(current(h)).toEqual(reading);
    }
  });

  test("already gone on the server counts as done", async () => {
    const h = await setup();
    const id = entryOn(h, 100);
    expect(remove(h, 100)).toBe("queued");
    await offline(h);
    await ok(
      h.admin.api.reading.books[":bookId"].progress[":id"].$delete({
        param: { bookId: h.books.dune, id },
      }),
    );
    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
    expect(current(h)?.entries).toEqual([]);
  });

  test("is refused for the final entry of a waiting finish and another user's entry", async () => {
    const h = await setup();
    finishBook(h.db, h.actor, { bookId: h.books.dune, date: "2026-11-21" });
    const final = entryOn(h, 600);
    expect(isRemovableEntry(h.db, h.admin.id, final)).toBe(false);
    expect(isRemovableEntry(h.db, h.admin.id, entryOn(h, 100))).toBe(true);
    expect(() =>
      removeProgress(h.db, h.actor, {
        bookId: h.books.dune,
        progressId: final,
      }),
    ).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(() =>
      removeProgress(
        h.db,
        { ...h.actor, userId: h.member.id },
        { bookId: h.books.dune, progressId: entryOn(h, 100) },
      ),
    ).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(waitingCount(h.db)).toBe(1);
  });
});

describe("moving a copy", () => {
  const copyRow = (h: Household, id: string) =>
    h.db.select().from(copy).where(eq(copy.id, id)).get();

  /** Two places, and Dune's copy on the shelf as a hardcover with a note. */
  async function placed() {
    const h = await setup();
    const { api } = h.admin;
    const place = async (name: string, parentId?: string) =>
      (await ok(api.locations.$post({ json: { name, parentId } }))).id;
    const room = await place("Living room");
    const shelf = await place("Shelf A", room);
    const study = await place("Study");
    const dune = { id: h.books.dune, copyId: h.copies.dune };
    const patch = (json: { locationId: string | null }) =>
      ok(api.books[":id"].copies[":copyId"].$patch({ param: dune, json }));
    await ok(
      api.books[":id"].copies[":copyId"].$patch({
        param: dune,
        json: { locationId: shelf, format: "hardcover", note: "Signed" },
      }),
    );
    await pullInto(h.db, api);
    return { h, room, shelf, study, patch };
  }

  test.each([true, false])(
    "made offline shows at once and keeps the format and the note (to a place: %s)",
    async (toPlace) => {
      const { h, study } = await placed();
      const locationId = toPlace ? study : null;
      moveCopies(h.db, h.actor, [{ copyId: h.copies.dune, locationId }]);
      const moved = expect.objectContaining({
        locationId,
        format: "hardcover",
        note: "Signed",
      });
      await offline(h);
      expect(copyRow(h, h.copies.dune)).toEqual(moved);
      expect(waitingIds(h.db).copies).toEqual(new Set([h.copies.dune]));

      await expectSynced(h);
      expect(copyRow(h, h.copies.dune)).toEqual(moved);
      expect(waitingIds(h.db).copies).toEqual(new Set());
    },
  );

  test("the last of several wins, also over one made elsewhere meanwhile", async () => {
    const { h, room, shelf, study, patch } = await placed();
    moveCopies(h.db, h.actor, [{ copyId: h.copies.dune, locationId: study }]);
    moveCopies(h.db, h.actor, [{ copyId: h.copies.dune, locationId: shelf }]);
    await patch({ locationId: room });

    await expectSynced(h);
    expect(copyRow(h, h.copies.dune)?.locationId).toBe(shelf);
  });

  test("of many copies, taken back before anything was sent, changes nothing", async () => {
    const { h, shelf, study } = await placed();
    const { api } = h.admin;
    const param = { id: h.books.dune };
    for (let more = 1; more < 14; more += 1) {
      await ok(
        api.books[":id"].copies.$post({
          param,
          json: { locationId: shelf, format: "paperback" },
        }),
      );
    }
    await pullInto(h.db, api);
    const onShelf = () => copiesAt(h.db, shelf).sort();
    const copyIds = onShelf();
    expect(copyIds).toHaveLength(14);

    for (const locationId of [study, shelf]) {
      moveCopies(
        h.db,
        h.actor,
        copyIds.map((copyId) => ({ copyId, locationId })),
      );
    }
    await offline(h);
    expect(onShelf()).toEqual(copyIds);

    await expectSynced(h);
    expect(onShelf()).toEqual(copyIds);
    expect(listRefused(h.db)).toEqual([]);
  });

  test("of a copy deleted meanwhile is listed as not sent", async () => {
    const { h, study } = await placed();
    moveCopies(h.db, h.actor, [
      { copyId: h.copies.letters, locationId: study },
    ]);
    await ok(
      h.admin.api.books[":id"].copies[":copyId"].$delete({
        param: { id: h.books.letters, copyId: h.copies.letters },
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({
        kind: "moveCopy",
        place: ["Study"],
        book: { id: h.books.letters, title: "Letters" },
        error: { code: "not_found", message: "Copy not found" },
      }),
    ]);
  });

  test("to a place deleted meanwhile is listed as not sent, and the copy is back", async () => {
    const { h, room, shelf } = await placed();
    const box = await ok(
      h.admin.api.locations.$post({ json: { name: "Box", parentId: room } }),
    );
    await pullInto(h.db, h.admin.api);
    moveCopies(h.db, h.actor, [{ copyId: h.copies.dune, locationId: box.id }]);
    const deleted = await h.admin.api.locations[":id"].$delete({
      param: { id: box.id },
      query: {},
    });
    expect(deleted.ok).toBe(true);

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({
        kind: "moveCopy",
        place: ["Living room", "Box"],
        error: { code: "bad_request", message: "Unknown location" },
      }),
    ]);
    expect(copyRow(h, h.copies.dune)?.locationId).toBe(shelf);
  });

  test("the phone knows is gone, or to such a place, is not queued", async () => {
    const { h, study } = await placed();
    for (const input of [
      { copyId: "gone", locationId: study },
      { copyId: h.copies.dune, locationId: "gone" },
    ]) {
      expect(() => moveCopies(h.db, h.actor, [input])).toThrow(
        new LocalRefusal("not_found"),
      );
    }
    expect(waitingCount(h.db)).toBe(0);
  });
});

describe("putting a wanted book somewhere else on the list", () => {
  const moves = (h: Household) =>
    h.db
      .select()
      .from(queuedChange)
      .all()
      .filter((row) => row.kind === "wantPlace")
      .map((row) => row.intent);

  test("made offline shows at once, and the same book again is one change", async () => {
    const h = await setupWanting();
    const { db, actor, wanted } = h;
    const { momo: a, hobbit: b, letters: c } = h.books;
    expect(wanted()).toEqual([c, b, a]);

    moveWanted(db, actor, { bookId: a, beside: { before: c } });
    expect(wanted()).toEqual([a, c, b]);
    moveWanted(db, actor, { bookId: a, beside: { after: c } });
    expect(wanted()).toEqual([c, a, b]);
    expect(moves(h)).toEqual([{ bookId: a, after: c }]);

    moveWanted(db, actor, { bookId: b, beside: { before: c } });
    expect(wanted()).toEqual([b, c, a]);
    expect(moves(h)).toHaveLength(2);

    await offline(h);
    expect(wanted()).toEqual([b, c, a]);
    await expectSynced(h);
    expect(wanted()).toEqual([b, c, a]);
  });

  test("leaves a book wanted later on top, and can go beside it", async () => {
    const h = await setupWanting();
    const { db, actor, wanted } = h;
    const { momo: a, hobbit: b, letters: c, emma } = h.books;
    moveWanted(db, actor, { bookId: a, beside: { before: c } });
    setReadingStatus(db, actor, {
      bookId: emma,
      status: "want",
      date: "2026-11-20",
    });
    expect(wanted()).toEqual([emma, a, c, b]);
    // Sent after the wish it stands beside, though it replaces an earlier move.
    moveWanted(db, actor, { bookId: a, beside: { before: emma } });
    expect(moves(h)).toEqual([{ bookId: a, before: emma }]);

    await expectSynced(h);
    expect(listRefused(db)).toEqual([]);
    expect(wanted()).toEqual([a, emma, c, b]);
  });

  test("is a change of its own after another book's, and while one is sent", async () => {
    const h = await setupWanting();
    const { db, actor, wanted } = h;
    const { momo: a, hobbit: b, letters: c } = h.books;
    moveWanted(db, actor, { bookId: a, beside: { before: c } });
    moveWanted(db, actor, { bookId: b, beside: { before: a } });
    moveWanted(db, actor, { bookId: a, beside: { before: b } });
    expect(moves(h)).toHaveLength(3);

    const last = db.select().from(queuedChange).all().at(-1);
    if (!last) throw new Error("No change waits");
    takeForSending(db, asChange(last), Date.now());
    moveWanted(db, actor, { bookId: a, beside: { after: c } });
    expect(moves(h)).toHaveLength(4);

    await expectSynced(h);
    expect(wanted()).toEqual([b, c, a]);
  });

  test("changes nothing where the book stands already or the other one is gone", async () => {
    const h = await setupWanting();
    const { db, actor, wanted } = h;
    const { momo: a, hobbit: b, letters: c, dune } = h.books;
    const told = vi.fn();
    const stop = subscribe(told);
    for (const move of [
      { bookId: a, beside: { after: b } },
      { bookId: b, beside: { before: a } },
      { bookId: a, beside: { before: "gone" } },
      { bookId: a, beside: { before: dune } },
      { bookId: dune, beside: { before: a } },
      { bookId: "gone", beside: { after: a } },
    ]) {
      expect(() => moveWanted(db, actor, move)).not.toThrow();
    }
    stop();
    expect(told).not.toHaveBeenCalled();
    expect(waitingCount(db)).toBe(0);
    expect(wanted()).toEqual([c, b, a]);
  });

  test("is not put back on top of itself when something else is undone", async () => {
    const h = await setupWanting();
    const { db, actor, wanted } = h;
    const { momo: a, hobbit: b, letters: c, dune } = h.books;
    // Made again on the order they led to, these two would lead to another one.
    moveWanted(db, actor, { bookId: a, beside: { after: c } });
    moveWanted(db, actor, { bookId: c, beside: { after: b } });
    expect(wanted()).toEqual([a, b, c]);

    const readingId = finishBook(db, actor, {
      bookId: dune,
      date: "2026-11-20",
    });
    expect(
      undoFinishBook(db, actor, {
        bookId: dune,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("discarded");
    expect(wanted()).toEqual([a, b, c]);

    const progressId = logProgress(db, actor, {
      bookId: dune,
      date: "2026-11-20",
      page: 200,
    });
    expect(removeProgress(db, actor, { bookId: dune, progressId })).toBe(
      "dropped",
    );
    expect(wanted()).toEqual([a, b, c]);

    await expectSynced(h);
    expect(wanted()).toEqual([a, b, c]);
  });

  test("puts no waiting mark on the book", async () => {
    const h = await setupWanting();
    const { momo: a, letters: c } = h.books;
    moveWanted(h.db, h.actor, { bookId: a, beside: { before: c } });
    await offline(h);
    expect(waitingIds(h.db).readings).toEqual(new Set());
  });
});

describe("how a book was read", () => {
  async function formats() {
    const server = createTestApp();
    const h = await queueHousehold(server);
    const { api } = h.admin;
    const { only, withPdf } = await addAudiobooks(server, h);
    const { dune, momo, hobbit, letters } = h.books;
    await addPdf(api, momo);
    await addPdf(api, hobbit);
    await addPdf(api, letters);
    const borrowedOn = "2026-11-01";
    const borrowed = await ok(
      api.books.$post({
        json: {
          title: "Borrowed",
          authors: [],
          borrowedFrom: { name: "Nora" },
          borrowedOn,
        },
      }),
    );
    const borrowedToo = await ok(
      api.books.$post({
        json: {
          title: "Borrowed And Scanned",
          authors: [],
          borrowedFrom: { name: "Nora" },
          borrowedOn,
        },
      }),
    );
    await addPdf(api, borrowedToo.id);
    const wanted = await ok(
      api.books.$post({
        json: { title: "Wanted", authors: [], wantToRead: true },
      }),
    );
    await pullInto(h.db, api);

    const date = "2026-11-20";
    const start = (bookId: string) =>
      setReadingStatus(h.db, h.actor, { bookId, status: "reading", date });
    const finish = (bookId: string, day = date) =>
      finishBook(h.db, h.actor, { bookId, date: day });
    const current = (bookId: string) =>
      getMyReading(h.db, h.admin.id, bookId)?.current;
    const format = (bookId: string) => current(bookId)?.format;
    return {
      ...h,
      start,
      finish,
      current,
      format,
      dune,
      momo,
      hobbit,
      letters,
      audioOnly: only,
      audioAndPdf: withPdf,
      borrowed: borrowed.id,
      borrowedToo: borrowedToo.id,
      wanted: wanted.id,
    };
  }

  test("is filled in offline as the server fills it in", async () => {
    const h = await formats();
    const { db, actor } = h;
    const date = "2026-11-20";

    h.finish(h.dune);
    h.finish(h.momo);
    h.finish(h.wanted);
    h.finish(h.borrowed);
    h.finish(h.borrowedToo);
    h.start(h.hobbit);
    logPageReached(db, actor, { bookId: h.hobbit, date, page: 40 });
    h.start(h.audioAndPdf);
    logProgress(db, actor, { bookId: h.audioAndPdf, date, time: 1 });
    h.start(h.letters);
    logPageReached(db, actor, {
      bookId: h.letters,
      date,
      page: 40,
      pageCount: 100,
    });
    const whileReading = h.format(h.hobbit);
    h.finish(h.hobbit);
    h.finish(h.audioAndPdf);
    logProgress(db, actor, { bookId: h.letters, date, page: 80 });
    h.finish(h.letters);
    await offline(h);

    const books = [
      h.dune,
      h.momo,
      h.wanted,
      h.borrowed,
      h.borrowedToo,
      h.hobbit,
      h.audioAndPdf,
      h.letters,
    ];
    const expected = [
      "print",
      null,
      null,
      "print",
      null,
      "ebook",
      "audiobook",
      null,
    ];
    const logged = () =>
      (
        tablesOf(db).reading_progress as {
          page: number | null;
          time: number | null;
          automatic: number | null;
        }[]
      )
        .map(({ page, time, automatic }) => `${page} ${time} ${automatic}`)
        .sort();
    expect(whileReading).toBeNull();
    expect(books.map(h.format)).toEqual(expected);
    const offlineEntries = logged();

    await expectSynced(h);
    expect(books.map(h.format)).toEqual(expected);
    expect(logged()).toEqual(offlineEntries);
  });

  test("is filled in when the last page finishes the book", async () => {
    const h = await formats();
    const { db, actor, dune } = h;
    logProgress(db, actor, { bookId: dune, date: "2026-11-20", page: 600 });
    await offline(h);
    expect(h.format(dune)).toBe("print");
    await expectSynced(h);
    expect(h.format(dune)).toBe("print");
  });

  test("is changed only by the review once the book is read", async () => {
    const h = await formats();
    const { db, actor, dune: bookId } = h;
    const readingId = h.finish(bookId);
    setReview(db, actor, { bookId, readingId, format: "ebook" });
    setReview(db, actor, { bookId, readingId, rating: 4 });
    expect(h.format(bookId)).toBe("ebook");
    await expectSynced(h);
    expect(h.format(bookId)).toBe("ebook");

    setReview(db, actor, { bookId, readingId, format: null });
    h.finish(bookId, "2026-11-21");
    expect(h.format(bookId)).toBeNull();
    await expectSynced(h);
    expect(h.format(bookId)).toBeNull();
  });

  test("stays when the book is not finished yet, not when it is read again", async () => {
    const h = await formats();
    const { db, actor, dune: bookId } = h;
    const readingId = h.finish(bookId);
    setReview(db, actor, { bookId, readingId, format: "ebook" });
    reopenBook(db, actor, { bookId });
    expect(h.format(bookId)).toBe("ebook");
    h.finish(bookId);
    expect(h.format(bookId)).toBe("ebook");
    await expectSynced(h);
    expect(h.format(bookId)).toBe("ebook");

    h.start(bookId);
    await expectSynced(h);
    const mine = getMyReading(db, h.admin.id, bookId);
    expect(mine?.current?.format).toBeNull();
    expect(mine?.earlier[0]?.format).toBe("ebook");
  });

  test("is forgotten when the finish is taken back to wanted", async () => {
    const h = await formats();
    const { db, actor, dune: bookId } = h;
    const readingId = h.finish(bookId);
    await expectSynced(h);
    expect(h.format(bookId)).toBe("print");

    undoFinishBook(db, actor, {
      bookId,
      readingId,
      undo: { kind: "reopen", status: "want" },
    });
    expect(h.current(bookId)).toEqual(
      expect.objectContaining({ status: "want", format: null }),
    );
    await expectSynced(h);
    expect(h.current(bookId)).toEqual(
      expect.objectContaining({ status: "want", format: null }),
    );
  });

  test("a last page removed before it is sent gives the format from before again", async () => {
    const h = await formats();
    const { db, actor, dune: bookId } = h;
    const readingId = h.finish(bookId);
    setReview(db, actor, { bookId, readingId, format: "ebook" });
    reopenBook(db, actor, { bookId });
    await expectSynced(h);
    const before = tablesOf(db);

    const progressId = logProgress(db, actor, {
      bookId,
      date: "2026-11-21",
      page: 600,
    });
    expect(removeProgress(db, actor, { bookId, progressId })).toBe("dropped");
    expect(tablesOf(db)).toEqual(before);
    await expectSynced(h);
  });

  test("an answer taken back with Undo leaves nothing to send", async () => {
    const h = await formats();
    const { db, actor, dune: bookId } = h;
    const readingId = h.finish(bookId);
    setReview(db, actor, { bookId, readingId, format: "ebook" });
    expect(
      undoFinishBook(db, actor, {
        bookId,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("discarded");
    expect(waitingCount(db)).toBe(0);
    expect(h.current(bookId)).toMatchObject({
      status: "reading",
      format: null,
    });
    await expectSynced(h);
  });

  test("a finish taken back gives the read its format from before again", async () => {
    const h = await formats();
    const { db, actor, dune: bookId } = h;
    const readingId = h.finish(bookId);
    setReview(db, actor, { bookId, readingId, format: "ebook" });
    reopenBook(db, actor, { bookId });
    await expectSynced(h);
    const before = tablesOf(db);

    h.finish(bookId);
    setReview(db, actor, { bookId, readingId, format: "print" });
    expect(
      undoFinishBook(db, actor, {
        bookId,
        readingId,
        undo: { kind: "reopen", status: "reading" },
      }),
    ).toBe("discarded");
    expect(h.format(bookId)).toBe("ebook");
    expect(tablesOf(db)).toEqual(before);
    await expectSynced(h);
  });

  test("refuses an unknown format", async () => {
    const h = await formats();
    const { db, actor, dune: bookId } = h;
    const readingId = h.finish(bookId);
    expect(() =>
      setReview(db, actor, { bookId, readingId, format: "vinyl" as "print" }),
    ).toThrow(LocalRefusal);
  });
});

describe("undoing a loan", () => {
  const lendToNina = (h: Household) =>
    lendCopy(h.db, h.actor, {
      copyId: h.copies.hobbit,
      contact: { name: "Nina" },
      startedOn: "2026-11-17",
    });
  const returnFirst = async () => {
    const h = await setup();
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-15" });
    await sync(h.db, h.server);
    return h;
  };
  const ninas = (h: Household) =>
    listContacts(h.db).filter(({ name }) => name === "Nina");
  /** The server as the app reaches it for "Delete this entry". */
  const server = (h: Household) => ({
    sync: () => sync(h.db, h.server),
    remove: async (id: string) =>
      void (await ok(h.member.api.loans[":id"].$delete({ param: { id } }))),
  });
  const onServer = async (h: Household) =>
    JSON.stringify((await h.serverTables()).loan);

  test("before anything was sent leaves no loan, person or change", async () => {
    const h = await returnFirst();
    const before = tablesOf(h.db);
    const loanId = lendToNina(h);
    expect(forgetLend(h.db, loanId)).toBe(true);
    expect(waitingCount(h.db)).toBe(0);
    expect(tablesOf(h.db)).toEqual(before);
    expect(ninas(h)).toEqual([]);
  });

  test("takes the changes of the loan along", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    editLoan(h.db, h.actor, { loanId, note: "with care" });
    expect(forgetLend(h.db, loanId)).toBe(true);
    expect(waitingCount(h.db)).toBe(0);
  });

  test("keeps the person another waiting loan names", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    lendCopy(h.db, h.actor, {
      copyId: h.copies.momo,
      contact: { name: "Nina" },
      startedOn: "2026-11-17",
    });
    forgetLend(h.db, loanId);
    expect(ninas(h)).toHaveLength(1);
    expect(waitingCount(h.db)).toBe(1);
  });

  test("changes nothing once it was sent or is on its way", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    const row = h.db.select().from(queuedChange).get();
    if (row) takeForSending(h.db, asChange(row), Date.now());
    const before = tablesOf(h.db);
    expect(forgetLend(h.db, loanId)).toBe(false);
    expect(waitingCount(h.db)).toBe(1);
    expect(tablesOf(h.db)).toEqual(before);
  });

  test("takes back a loan made offline soon after a run", async () => {
    const h = await returnFirst();
    h.net.fault = () => "fail";
    const loanId = lendToNina(h);
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(forgetLend(h.db, loanId)).toBe(true);
    h.net.reached = [];
    await expectSynced(h);
    expect(h.net.reached.join()).not.toContain("/lent");
  });

  test("sends nothing of a loan undone while the server is asked", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    h.net.reached = [];
    h.net.fault = (request) => {
      if (request.url.endsWith("/instance")) forgetLend(h.db, loanId);
      return undefined;
    };
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(h.net.reached.join()).not.toContain("/lent");
  });

  // SQLite gives the number of the deleted last change to the next one.
  test("sends a loan made in place of one undone while the server is asked", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    let next: string | undefined;
    h.net.fault = (request) => {
      if (request.url.endsWith("/instance") && !next) {
        forgetLend(h.db, loanId);
        next = lendCopy(h.db, h.actor, {
          copyId: h.copies.hobbit,
          contact: { name: "Ben" },
          startedOn: "2026-11-17",
        });
      }
      return undefined;
    };
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(waitingCount(h.db)).toBe(0);
    expect(await onServer(h)).toContain(next);
    expect(await onServer(h)).not.toContain(loanId);
  });

  test("deletes on the server what was sent", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    await sync(h.db, h.server);
    expect(await undoLend(h.db, loanId, server(h))).toBe("undone");
    expect(await onServer(h)).not.toContain(loanId);
  });

  // A server asked to delete a loan it does not know answers "not found".
  test("deleting one whose lend waits sends nothing of it", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    h.net.reached = [];
    expect(await deleteLoan(h.db, loanId, server(h))).toBe(true);
    await expectSynced(h);
    expect(h.net.reached.join()).not.toContain("/lent");
    expect(await onServer(h)).not.toContain(loanId);
  });

  test("deleting one that has ended takes it off the server", async () => {
    const h = await returnFirst();
    expect(await deleteLoan(h.db, h.hobbitLoan, server(h))).toBe(true);
    expect(await onServer(h)).not.toContain(h.hobbitLoan);
  });

  test("deleting one that may be on its way sends it first", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    h.net.fault = (request) =>
      request.url.endsWith("/lent") ? "drop" : undefined;
    await sync(h.db, h.server);
    h.net.fault = () => "fail";
    const remove = vi.fn();
    expect(await deleteLoan(h.db, loanId, { ...server(h), remove })).toBe(
      false,
    );
    expect(remove).not.toHaveBeenCalled();
    h.net.fault = () => undefined;
    expect(await deleteLoan(h.db, loanId, server(h))).toBe(true);
    expect(waitingCount(h.db)).toBe(0);
    expect(await onServer(h)).not.toContain(loanId);
  });

  test("sends a loan whose answer was lost again before deleting it", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    h.net.fault = (request) =>
      request.url.endsWith("/lent") ? "drop" : undefined;
    await sync(h.db, h.server);
    h.net.fault = () => undefined;
    expect(await undoLend(h.db, loanId, server(h))).toBe("undone");
    expect(waitingCount(h.db)).toBe(0);
    expect(await onServer(h)).not.toContain(loanId);
  });

  test("needs the server while the loan may be on its way", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    h.net.fault = (request) =>
      request.url.endsWith("/lent") ? "drop" : undefined;
    await sync(h.db, h.server);
    h.net.fault = () => "fail";
    const remove = vi.fn();
    expect(await undoLend(h.db, loanId, { ...server(h), remove })).toBe(
      "needs-server",
    );
    expect(remove).not.toHaveBeenCalled();
    expect(waitingCount(h.db)).toBe(1);
  });

  test("passes on why the deletion failed", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    await sync(h.db, h.server);
    const remove = () => Promise.reject(new Error("unreachable"));
    await expect(
      undoLend(h.db, loanId, { ...server(h), remove }),
    ).rejects.toThrow("unreachable");
  });

  test("does nothing when the book has come back since", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    returnLoan(h.db, h.actor, { loanId, endedOn: "2026-11-18" });
    const remove = vi.fn();
    expect(await undoLend(h.db, loanId, { ...server(h), remove })).toBe(
      "returned",
    );
    expect(waitingCount(h.db)).toBe(2);
    expect(remove).not.toHaveBeenCalled();
  });

  test("leaves a later loan alone", async () => {
    const h = await returnFirst();
    const loanId = lendToNina(h);
    await sync(h.db, h.server);
    await ok(
      h.member.api.loans[":id"].return.$post({
        param: { id: loanId },
        json: { endedOn: "2026-11-18" },
      }),
    );
    const remove = vi.fn();
    expect(await undoLend(h.db, loanId, { ...server(h), remove })).toBe(
      "returned",
    );
    expect(remove).not.toHaveBeenCalled();
  });
});
