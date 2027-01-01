import { toneOf } from "@hootshelf/core";
import { createTestApp } from "@hootshelf/server/test";
import { asc, eq, sql } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";
import { listContacts } from "./contacts.ts";
import { getBook, libraryFacets, librarySummary } from "./library.ts";
import { listLoans } from "./loans.ts";
import { savePosition } from "./positions.ts";
import {
  hasLoaded,
  narratorsFormat,
  oldestSyncFormat,
  pullRequest,
  syncFormat,
} from "./pull.ts";
import {
  editLoan,
  finishBook,
  isRemovableEntry,
  lendCopy,
  logPageReached,
  logProgress,
  moveWanted,
  removeBooks,
  removeProgress,
  reopenLoan,
  returnLoan,
  setReadingStatus,
  setReview,
  undoFinishBook,
} from "./queue.ts";
import {
  discardRefused,
  discardStuck,
  listRefused,
  listStuck,
  retryStuck,
  stuckAfter,
  waitingCount,
  waitingIds,
} from "./queue-list.ts";
import { dependsOnRefused } from "./queue-send.ts";
import { getMyReading, householdReading } from "./reading.ts";
import {
  book,
  meta,
  prepareLocalDb,
  queuedChange,
  reading,
  readingPosition,
} from "./schema.ts";
import {
  copyOwnerIn,
  createSessionStore,
  writeCopyOwner,
} from "./session-store.ts";
import {
  holdBackMs,
  instanceCacheTtlMs,
  sync,
  syncState,
  wipe,
} from "./sync.ts";
import {
  addCover,
  addPdf,
  localCopy,
  ok,
  pullInto,
  queueHousehold,
  tablesOf,
} from "./test/fixture.ts";
import { setupWanting } from "./test/queue-setup.ts";
import { todayNeeds } from "./today.ts";
import { subscribe } from "./version.ts";
import { linksAreOff } from "./wishlist-links.ts";

const setup = () => queueHousehold(createTestApp());
type Household = Awaited<ReturnType<typeof setup>>;

const pathOf = (request: Request) => new URL(request.url).pathname;
const isQueued = (request: Request) =>
  !["/api/v1/instance", "/api/v1/sync/pull"].includes(pathOf(request));
const queuedReached = (h: Household) =>
  h.net.reached.filter(
    (r) => !r.endsWith("/api/v1/instance") && !r.endsWith("/api/v1/sync/pull"),
  );

async function expectSynced(h: Household) {
  h.net.fault = () => undefined;
  expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
  expect(tablesOf(h.db)).toEqual(await h.serverTables());
  expect(waitingCount(h.db)).toBe(0);
}

const queuedSeqs = (h: Household) =>
  h.db
    .select({ seq: queuedChange.seq })
    .from(queuedChange)
    .orderBy(asc(queuedChange.seq))
    .all()
    .map((row) => row.seq);

const queue = (h: Household) =>
  h.db
    .select({ kind: queuedChange.kind, state: queuedChange.state })
    .from(queuedChange)
    .orderBy(asc(queuedChange.seq))
    .all();

describe("a lost answer", () => {
  test("sends the change again and the server keeps it once", async () => {
    const h = await setup();
    const { db, actor, books } = h;
    setReadingStatus(db, actor, {
      bookId: books.momo,
      status: "reading",
      date: "2026-11-10",
    });
    logProgress(db, actor, {
      bookId: books.momo,
      date: "2026-11-11",
      page: 50,
      pageCount: 300,
    });
    const momoReadingId = finishBook(db, actor, {
      bookId: books.momo,
      date: "2026-11-12",
    });
    setReview(db, actor, {
      bookId: books.momo,
      readingId: momoReadingId,
      rating: 4,
      note: "Time thieves",
    });
    const lettersReadingId = finishBook(db, actor, {
      bookId: books.letters,
      date: null,
    });
    undoFinishBook(db, actor, {
      bookId: books.letters,
      readingId: lettersReadingId,
      undo: { kind: "reopen", status: "reading" },
    });
    logPageReached(db, actor, {
      bookId: books.dune,
      date: "2026-11-12",
      page: 150,
    });
    // The last page finishes Dune.
    logProgress(db, actor, {
      bookId: books.dune,
      date: "2026-11-13",
      page: 600,
    });
    const loanId = lendCopy(db, actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-10",
    });
    returnLoan(db, actor, { loanId, endedOn: "2026-11-12" });
    editLoan(db, actor, {
      loanId,
      contact: { name: "Olga" },
      startedOn: "2026-11-10",
      endedOn: "2026-11-12",
      dueOn: "2026-11-30",
      note: "Signed",
    });
    removeBooks(db, actor, { bookIds: [books.letters] });
    const shown = tablesOf(db);
    const total = waitingCount(db);

    const answered = new Set<string>();
    h.net.fault = async (request) => {
      if (!isQueued(request)) return undefined;
      const key = `${request.method} ${request.url} ${await request.text()}`;
      if (answered.has(key)) return undefined;
      answered.add(key);
      return "drop";
    };
    for (let run = 0; run < total; run++) {
      expect(await sync(db, h.server)).toEqual({ status: "offline" });
      expect(waitingCount(db)).toBe(total - run);
    }
    expect(tablesOf(db)).toEqual(shown);

    await expectSynced(h);
    expect(queuedReached(h)).toHaveLength(total * 2);
    const rows = tablesOf(db) as Record<string, Record<string, unknown>[]>;
    const of = (table: string, column: string, value: unknown) =>
      rows[table]?.filter((row) => row[column] === value) ?? [];
    expect(of("reading", "book_id", books.momo)).toHaveLength(1);
    // The removal went through twice without a refusal.
    expect(getBook(db, books.letters)).toBeNull();
    expect(listRefused(db)).toEqual([]);
    expect(of("reading", "book_id", books.momo)).toEqual([
      expect.objectContaining({ rating: 4, note: "Time thieves" }),
    ]);
    expect(of("reading", "book_id", books.dune)).toEqual([
      expect.objectContaining({ status: "read", ended_on: "2026-11-13" }),
    ]);
    expect(of("loan", "copy_id", h.copies.dune)).toHaveLength(1);
    expect(of("contact", "name", "Nina")).toHaveLength(1);
    const momoReading = getMyReading(db, h.admin.id, books.momo)?.current;
    expect(
      of("reading_progress", "reading_id", momoReading?.id).map((p) => p.page),
    ).toEqual(expect.arrayContaining([50, 300]));
    expect(of("reading_progress", "reading_id", momoReading?.id)).toHaveLength(
      2,
    );
  });
});

describe("a refused change", () => {
  test("of a copy lent by someone else meanwhile", async () => {
    const h = await setup();
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
    });
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });
    await ok(
      h.member.api.loans.lent.$post({
        json: {
          copyId: h.copies.dune,
          contact: { name: "Tom" },
          startedOn: "2026-11-19",
        },
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([
      {
        id: expect.any(Number),
        kind: "lend",
        book: { id: h.books.dune, title: "Dune" },
        contactName: "Nina",
        date: "2026-11-20",
        dueOn: null,
        note: null,
        queuedAt: expect.any(Number),
        error: { code: "copy_lent", message: "The copy is lent out" },
      },
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current?.page).toBe(
      200,
    );
    expect(listContacts(h.db).map((c) => c.name)).toEqual(["Lena", "Tom"]);
    expect(queue(h)).toEqual([{ kind: "lend", state: "refused" }]);

    const [refused] = listRefused(h.db);
    discardRefused(h.db, refused?.id ?? 0);
    expect(listRefused(h.db)).toEqual([]);
    expect(queue(h)).toEqual([]);
  });

  test("of a book removed meanwhile", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.letters,
      status: "want",
      date: "2026-11-20",
    });
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-20" });
    await ok(
      h.admin.api.books[":id"].copies[":copyId"].$delete({
        param: { id: h.books.letters, copyId: h.copies.letters },
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({
        kind: "status",
        status: "want",
        book: { id: h.books.letters, title: "Letters" },
        error: { code: "not_found", message: "Book not found" },
      }),
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.letters)).toBeNull();
    expect(listLoans(h.db, "returned").items.map((l) => l.id)).toEqual([
      h.hobbitLoan,
    ]);
  });

  test("of a reading finished elsewhere meanwhile", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.dune,
      status: "abandoned",
      date: "2026-11-20",
    });
    lendCopy(h.db, h.actor, {
      copyId: h.copies.letters,
      contact: { id: h.lena },
      startedOn: "2026-11-20",
    });
    await ok(
      h.admin.api.reading.books[":bookId"].finish.$post({
        param: { bookId: h.books.dune },
        json: { date: "2026-11-18" },
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({
        kind: "status",
        status: "abandoned",
        error: expect.objectContaining({ code: "reading_changed" }),
      }),
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "read", endedOn: "2026-11-18" }),
    );
    expect(listLoans(h.db, "lent").total).toBe(2);
  });
});

describe("undoing a finish that was sent", () => {
  async function reopened(h: Household) {
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-21",
    });
    await expectSynced(h);
    undoFinishBook(h.db, h.actor, {
      bookId: h.books.dune,
      readingId,
      undo: { kind: "reopen", status: "reading" },
    });
    return readingId;
  }

  test("sends the reopen with the read-through it saw", async () => {
    const h = await setup();
    const readingId = await reopened(h);
    const bodies: unknown[] = [];
    h.net.fault = async (request) => {
      if (pathOf(request).endsWith("/reopen"))
        bodies.push(await request.json());
      return undefined;
    };
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(bodies).toEqual([
      { status: "reading", ifCurrent: { id: readingId, status: "read" } },
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ id: readingId, status: "reading", page: 100 }),
    );
    await expectSynced(h);
  });

  test("is refused when the reading changed elsewhere meanwhile", async () => {
    const h = await setup();
    await reopened(h);
    await ok(
      h.admin.api.reading.books[":bookId"].$put({
        param: { bookId: h.books.dune },
        json: { status: "reading", date: "2026-11-22" },
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({
        kind: "reopen",
        status: "reading",
        book: { id: h.books.dune, title: "Dune" },
        error: expect.objectContaining({ code: "reading_changed" }),
      }),
    ]);
  });
});

describe("a refused removal", () => {
  test("of a book whose copy someone lent out meanwhile shows under Not sent, and the book comes back", async () => {
    const h = await setup();
    removeBooks(h.db, h.actor, { bookIds: [h.books.letters, h.books.momo] });
    expect(getBook(h.db, h.books.letters)).toBeNull();
    await ok(
      h.member.api.loans.lent.$post({
        json: {
          copyId: h.copies.momo,
          contact: { name: "Tom" },
          startedOn: "2026-11-19",
        },
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([
      {
        id: expect.any(Number),
        kind: "remove",
        count: 2,
        book: { id: h.books.letters, title: "Letters" },
        queuedAt: expect.any(Number),
        error: { code: "copy_lent", message: '"Momo" is lent out' },
      },
    ]);
    // Nothing was removed on the server, and the pull brought it back.
    expect(getBook(h.db, h.books.letters)?.copies).toHaveLength(1);
    expect(getBook(h.db, h.books.momo)?.copies).toHaveLength(1);
    expect(queue(h)).toEqual([{ kind: "remove", state: "refused" }]);
  });
});

describe("a removal that meets a copy and a file added since", () => {
  test("removes only what the person confirmed, and shows the book again", async () => {
    const h = await setup();
    const { letters } = h.books;
    removeBooks(h.db, h.actor, {
      bookIds: [letters],
      only: { copyIds: [h.copies.letters], files: [] },
    });
    expect(getBook(h.db, letters)).toBeNull();
    const fileId = await addPdf(h.member.api, letters);
    await ok(
      h.member.api.books[":id"].copies.$post({
        param: { id: letters },
        json: {},
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
    const book = getBook(h.db, letters);
    expect(book?.files.map((file) => file.id)).toEqual([fileId]);
    expect(book?.copies).toHaveLength(1);
    expect(book?.copies[0]?.id).not.toBe(h.copies.letters);
  });

  test("tells once that the book stays, also when the first answer got lost", async () => {
    const h = await setup();
    const { letters, dune } = h.books;
    const told: unknown[] = [];
    const server = {
      ...h.server,
      onBooksStay: (titles: unknown) => told.push(titles),
    };
    removeBooks(h.db, h.actor, {
      bookIds: [letters],
      only: { copyIds: [h.copies.letters], files: [] },
    });
    await addPdf(h.member.api, letters);
    h.net.fault = (request) => (isQueued(request) ? "drop" : undefined);
    expect(await sync(h.db, server)).toEqual({ status: "offline" });
    expect(told).toEqual([]);

    // Even when the pull after the answer fails.
    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/sync/pull" ? "fail" : undefined;
    expect(await sync(h.db, server)).toEqual({ status: "offline" });
    expect(told).toEqual([["Letters"]]);
    h.net.fault = () => undefined;
    expect(await sync(h.db, server)).toEqual({ status: "synced" });
    expect(told).toHaveLength(1);

    // Dune has a file nobody was asked about, Letters goes for good.
    await addPdf(h.member.api, dune);
    const files = getBook(h.db, letters)?.files ?? [];
    removeBooks(h.db, h.actor, {
      bookIds: [letters, dune],
      only: { copyIds: [h.copies.dune], files },
    });
    expect(await sync(h.db, server)).toEqual({ status: "synced" });
    expect(told).toEqual([["Letters"], [undefined]]);
  });

  test("tells nothing of a book kept in the histories", async () => {
    const h = await setup();
    const { momo } = h.books;
    const told: unknown[] = [];
    const server = {
      ...h.server,
      onBooksStay: (titles: unknown) => told.push(titles),
    };
    setReadingStatus(h.db, h.actor, {
      bookId: momo,
      status: "reading",
      date: "2026-11-10",
    });
    removeBooks(h.db, h.actor, { bookIds: [momo] });
    expect(await sync(h.db, server)).toEqual({ status: "synced" });
    expect(getBook(h.db, momo)).toMatchObject({ copies: [], files: [] });
    expect(told).toEqual([]);
  });

  test("keeps a file the phone has but the dialog did not count", async () => {
    const h = await setup();
    const { letters } = h.books;
    const fileId = await addPdf(h.member.api, letters);
    await pullInto(h.db, h.admin.api);
    removeBooks(h.db, h.actor, {
      bookIds: [letters],
      only: { copyIds: [h.copies.letters], files: [] },
    });
    expect(getBook(h.db, letters)).toMatchObject({
      copies: [],
      files: [{ id: fileId }],
    });
    await expectSynced(h);
  });

  test("keeps a file that was replaced since", async () => {
    const h = await setup();
    const { letters } = h.books;
    const fileId = await addPdf(h.member.api, letters);
    await pullInto(h.db, h.admin.api);
    const confirmed = {
      bookIds: [letters],
      only: {
        copyIds: [h.copies.letters],
        files: getBook(h.db, letters)?.files ?? [],
      },
    };
    await addPdf(h.member.api, letters);

    removeBooks(h.db, h.actor, confirmed);
    expect(getBook(h.db, letters)).toBeNull();
    await expectSynced(h);
    const kept = { copies: [], files: [{ id: fileId }] };
    expect(getBook(h.db, letters)).toMatchObject(kept);

    // From a dialog opened before the replacement was pulled.
    removeBooks(h.db, h.actor, confirmed);
    expect(getBook(h.db, letters)).toMatchObject(kept);
    await expectSynced(h);
  });

  test("is not sent to a 0.6 server, which would remove everything", async () => {
    const h = await setup();
    const { letters } = h.books;
    removeBooks(h.db, h.actor, {
      bookIds: [letters],
      only: { copyIds: [h.copies.letters], files: [] },
    });
    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/instance"
        ? Response.json({
            setupRequired: false,
            version: "0.6.1",
            syncFormats: [3, 4, 5, 6, 7],
            capabilities: { buyLink: true },
          })
        : undefined;
    expect(await sync(h.db, h.server)).toEqual({
      status: "unsupported",
      update: "server",
    });
    expect(h.net.reached).toEqual([]);
    expect(waitingCount(h.db)).toBe(1);
  });

  test("a removal queued by an app version without the ids still takes everything", async () => {
    const h = await setup();
    const { letters } = h.books;
    removeBooks(h.db, h.actor, { bookIds: [letters] });
    await addPdf(h.member.api, letters);
    await expectSynced(h);
    expect(getBook(h.db, letters)).toBeNull();
  });
});

describe("what a refusal takes along", () => {
  test("changes that build on a refused one are refused without being sent", async () => {
    const h = await setup();
    const { db, actor } = h;
    setReadingStatus(db, actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    logProgress(db, actor, {
      bookId: h.books.momo,
      date: "2026-11-21",
      page: 40,
      pageCount: 300,
    });
    finishBook(db, actor, { bookId: h.books.momo, date: "2026-11-22" });
    const loanId = lendCopy(db, actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
    });
    returnLoan(db, actor, { loanId, endedOn: "2026-11-22" });
    logProgress(db, actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });
    await ok(
      h.admin.api.reading.books[":bookId"].$put({
        param: { bookId: h.books.momo },
        json: { status: "want", date: "2026-11-19" },
      }),
    );
    await ok(
      h.member.api.loans.lent.$post({
        json: {
          copyId: h.copies.dune,
          contact: { name: "Tom" },
          startedOn: "2026-11-19",
        },
      }),
    );

    await expectSynced(h);
    expect(
      listRefused(db).map((change) => [change.kind, change.error.code]),
    ).toEqual([
      ["status", "reading_changed"],
      ["progress", dependsOnRefused],
      ["finish", dependsOnRefused],
      ["lend", "copy_lent"],
      ["return", dependsOnRefused],
    ]);
    expect(queuedReached(h)).toEqual([
      `PUT /api/v1/reading/books/${h.books.momo}`,
      "POST /api/v1/loans/lent",
      `POST /api/v1/reading/books/${h.books.dune}/progress`,
    ]);
    expect(getMyReading(db, h.admin.id, h.books.dune)?.current?.page).toBe(200);
  });

  test("a demo account's refusal is kept, unlike a proxy's 403", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    h.net.fault = (request) =>
      isQueued(request)
        ? Response.json(
            {
              error: {
                code: "demo_locked",
                message: "Demo accounts cannot be changed",
              },
            },
            { status: 403 },
          )
        : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({
        kind: "status",
        error: expect.objectContaining({ code: "demo_locked" }),
      }),
    ]);
    expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toBeNull();
  });

  test("stays marked as not confirmed until a pull brings the server's rows", async () => {
    const h = await setup();
    const loanId = lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
    });
    await ok(
      h.member.api.loans.lent.$post({
        json: {
          copyId: h.copies.dune,
          contact: { name: "Tom" },
          startedOn: "2026-11-19",
        },
      }),
    );
    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/sync/pull" ? "fail" : undefined;

    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(listRefused(h.db)).toHaveLength(1);
    expect(waitingCount(h.db)).toBe(0);
    expect(waitingIds(h.db).loans).toEqual(new Set([loanId]));
    expect(listLoans(h.db, "lent").items.map((l) => l.id)).toContain(loanId);

    await expectSynced(h);
    expect(waitingIds(h.db).loans).toEqual(new Set());
    expect(listLoans(h.db, "lent").items.map((l) => l.id)).not.toContain(
      loanId,
    );
  });
});

describe("telling subscribers", () => {
  test("once per run, after the waiting changes are back on top of the pull", async () => {
    const h = await setup();
    const { db, actor } = h;
    setReadingStatus(db, actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    lendCopy(db, actor, {
      copyId: h.copies.letters,
      contact: { id: h.lena },
      startedOn: "2026-11-20",
    });
    logProgress(db, actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });
    // Another device's entry makes the pull replace the progress table.
    await ok(
      h.admin.api.reading.books[":bookId"].progress.$post({
        param: { bookId: h.books.dune },
        json: { date: "2026-11-19", page: 150 },
      }),
    );
    h.net.fault = (request) =>
      pathOf(request).endsWith("/progress") ? 503 : undefined;
    const seen: (number | null | undefined)[] = [];
    const unsubscribe = subscribe(() => {
      seen.push(getMyReading(db, h.admin.id, h.books.dune)?.current?.page);
    });
    try {
      expect(await sync(db, h.server)).toEqual({ status: "held" });
    } finally {
      unsubscribe();
    }
    expect(seen).toEqual([200]);
  });

  test("not at all for a run that changed nothing", async () => {
    const h = await setup();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("changes overtaken elsewhere", () => {
  test("late progress joins the read-through finished elsewhere", async () => {
    const h = await setup();
    const progressId = logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-15",
      page: 300,
    });
    const readingId = getMyReading(h.db, h.admin.id, h.books.dune)?.current?.id;
    await ok(
      h.admin.api.reading.books[":bookId"].finish.$post({
        param: { bookId: h.books.dune },
        json: { date: "2026-11-18" },
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
    expect(
      (tablesOf(h.db).reading_progress as { id: string }[]).find(
        (p) => p.id === progressId,
      ),
    ).toEqual(expect.objectContaining({ reading_id: readingId, page: 300 }));
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "read", page: 600 }),
    );
  });

  test("a return of a loan returned elsewhere on another day counts as done", async () => {
    const h = await setup();
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-20" });
    await ok(
      h.admin.api.loans[":id"].return.$post({
        param: { id: h.hobbitLoan },
        json: { endedOn: "2026-11-10" },
      }),
    );

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
    expect(listLoans(h.db, "returned").items).toEqual([
      expect.objectContaining({ id: h.hobbitLoan, endedOn: "2026-11-10" }),
    ]);
    expect(todayNeeds(h.db, "2026-12-31")).toEqual([]);

    // "Undo" of one's own return must not open the other person's.
    expect(() =>
      reopenLoan(h.db, h.actor, {
        loanId: h.hobbitLoan,
        endedOn: "2026-11-20",
      }),
    ).toThrow(expect.objectContaining({ code: "returned" }));
    expect(waitingCount(h.db)).toBe(0);
    expect(listLoans(h.db, "returned").items).toHaveLength(1);
  });
});

describe("a person made up before a failed pull", () => {
  async function lentToNinaUnpulled(h: Household) {
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
    });
    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/sync/pull" ? "fail" : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(waitingCount(h.db)).toBe(0);
    const nina = listContacts(h.db).find((c) => c.name === "Nina");
    if (!nina) throw new Error("Nina is not on the phone");
    return nina.id;
  }

  async function expectBothLoansToNina(h: Household) {
    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
    const ninas = listLoans(h.db, "lent")
      .items.filter((l) => l.contact.name === "Nina")
      .map((l) => ({ book: l.book.id, contact: l.contact.id }));
    expect(ninas).toHaveLength(2);
    expect(ninas.map((l) => l.book).sort()).toEqual(
      [h.books.dune, h.books.letters].sort(),
    );
    expect(ninas[0]?.contact).toBe(ninas[1]?.contact);
    expect(listContacts(h.db).filter((c) => c.name === "Nina")).toHaveLength(1);
  }

  test("is lent to again by name", async () => {
    const h = await setup();
    const nina = await lentToNinaUnpulled(h);
    lendCopy(h.db, h.actor, {
      copyId: h.copies.letters,
      contact: { id: nina },
      startedOn: "2026-11-21",
    });
    await expectBothLoansToNina(h);
  });

  test("is sent by name when a lend was queued by the phone's id", async () => {
    const h = await setup();
    const nina = await lentToNinaUnpulled(h);
    lendCopy(h.db, h.actor, {
      copyId: h.copies.letters,
      contact: { id: nina },
      startedOn: "2026-11-21",
    });
    // As an app that decided only when queuing kept it.
    const row = h.db.select().from(queuedChange).get();
    h.db
      .update(queuedChange)
      .set({
        intent: { ...(row?.intent as object), contact: { id: nina } },
        tables: ["loan"],
      })
      .run();
    await expectBothLoansToNina(h);
  });
});

describe("removing a progress entry", () => {
  const current = (h: Household, bookId: string) =>
    getMyReading(h.db, h.admin.id, bookId)?.current;
  const pagesOf = (h: Household, bookId: string) =>
    current(h, bookId)?.entries.map((entry) => entry.page);

  test("that saved the book's length keeps it for the entry logged after it", async () => {
    const h = await setup();
    const bookId = h.books.momo;
    setReadingStatus(h.db, h.actor, {
      bookId,
      status: "reading",
      date: "2026-11-10",
    });
    await expectSynced(h);
    const progressId = logProgress(h.db, h.actor, {
      bookId,
      date: "2026-11-11",
      time: 3_600_000,
      duration: 36_000_000,
    });
    logProgress(h.db, h.actor, { bookId, date: "2026-11-12", time: 7_200_000 });
    removeProgress(h.db, h.actor, { bookId, progressId });

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
    expect(getBook(h.db, bookId)?.duration).toBe(36_000_000);
    expect(current(h, bookId)?.entries.map((entry) => entry.time)).toEqual([
      7_200_000,
    ]);
  });

  test("that saved the page count keeps it for a finish made after it", async () => {
    const h = await setup();
    const bookId = h.books.momo;
    setReadingStatus(h.db, h.actor, {
      bookId,
      status: "reading",
      date: "2026-11-10",
    });
    await expectSynced(h);
    const progressId = logProgress(h.db, h.actor, {
      bookId,
      date: "2026-11-11",
      page: 40,
      pageCount: 300,
    });
    finishBook(h.db, h.actor, { bookId, date: "2026-11-12" });
    removeProgress(h.db, h.actor, { bookId, progressId });

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
    expect(getBook(h.db, bookId)?.pageCount).toBe(300);
    expect(pagesOf(h, bookId)).toEqual([300]);
  });

  test("is sent although the server refuses the reader's raise of it", async () => {
    for (const lostAnswer of [false, true]) {
      const h = await setup();
      const bookId = h.books.dune;
      const reached = (page: number) =>
        logPageReached(h.db, h.actor, { bookId, date: "2026-11-20", page });
      reached(120);
      if (lostAnswer) {
        h.net.fault = (request) => (isQueued(request) ? "drop" : undefined);
        expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
      } else {
        await expectSynced(h);
      }
      const progressId = reached(140) ?? "";
      expect(removeProgress(h.db, h.actor, { bookId, progressId })).toBe(
        "queued",
      );
      await ok(
        h.admin.api.books[":id"].$patch({
          param: { id: bookId },
          json: { pageCount: 130 },
        }),
      );

      await expectSynced(h);
      expect(pagesOf(h, bookId)).toEqual([100]);
    }
  });

  test("is not offered for a finish until a pull has brought the server's entry", async () => {
    const h = await setup();
    const bookId = h.books.dune;
    const finalEntry = () =>
      current(h, bookId)?.entries.find((entry) => entry.page === 600)?.id ?? "";
    finishBook(h.db, h.actor, { bookId, date: "2026-11-20" });
    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/sync/pull" ? "fail" : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(waitingCount(h.db)).toBe(0);
    expect(isRemovableEntry(h.db, h.admin.id, finalEntry())).toBe(false);
    expect(() =>
      removeProgress(h.db, h.actor, { bookId, progressId: finalEntry() }),
    ).toThrow(expect.objectContaining({ code: "not_found" }));

    await expectSynced(h);
    expect(isRemovableEntry(h.db, h.admin.id, finalEntry())).toBe(true);
    removeProgress(h.db, h.actor, { bookId, progressId: finalEntry() });
    await expectSynced(h);
    expect(current(h, bookId)).toEqual(
      expect.objectContaining({ status: "reading", page: 100 }),
    );
  });

  test("is offered for a last page logged by hand after a failed pull", async () => {
    const h = await setup();
    const bookId = h.books.dune;
    logProgress(h.db, h.actor, { bookId, date: "2026-11-19", page: 200 });
    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/sync/pull" ? "fail" : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    const progressId = logProgress(h.db, h.actor, {
      bookId,
      date: "2026-11-20",
      page: 600,
    });
    expect(isRemovableEntry(h.db, h.admin.id, progressId)).toBe(true);
    removeProgress(h.db, h.actor, { bookId, progressId });
    await expectSynced(h);
    expect(pagesOf(h, bookId)).toEqual(expect.arrayContaining([100, 200]));
  });
});

describe("a pull while changes wait", () => {
  test("keeps showing them on top of what it brought", async () => {
    const h = await setup();
    let loanId = "";
    h.net.fault = async (request) => {
      if (pathOf(request) !== "/api/v1/sync/pull") return undefined;
      h.net.fault = () => undefined;
      // Made while the pull was on its way, so it cannot contain them.
      setReadingStatus(h.db, h.actor, {
        bookId: h.books.momo,
        status: "want",
        date: "2026-11-20",
      });
      loanId = lendCopy(h.db, h.actor, {
        copyId: h.copies.letters,
        contact: { name: "Nina" },
        startedOn: "2026-11-20",
      });
      await ok(
        h.member.api.reading.books[":bookId"].$put({
          param: { bookId: h.books.dune },
          json: { status: "want", date: "2026-11-01" },
        }),
      );
      return undefined;
    };

    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(waitingCount(h.db)).toBe(2);
    expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toEqual(
      expect.objectContaining({ status: "want" }),
    );
    expect(householdReading(h.db, h.admin.id, h.books.dune)?.items).toEqual([
      expect.objectContaining({ status: "want", user: expect.anything() }),
    ]);
    expect(
      listLoans(h.db, "lent").items.filter((l) => l.id === loanId),
    ).toHaveLength(1);
    expect(listContacts(h.db).filter((c) => c.name === "Nina")).toHaveLength(1);

    await expectSynced(h);
  });

  test("keeps a held loan to a new person when only the people changed", async () => {
    const h = await setup();
    const loanId = lendCopy(h.db, h.actor, {
      copyId: h.copies.letters,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
    });
    await ok(h.member.api.contacts.$post({ json: { name: "Tom" } }));
    h.net.fault = (request) => (isQueued(request) ? 503 : undefined);

    expect(await sync(h.db, h.server)).toEqual({ status: "held" });
    expect(listContacts(h.db).map((c) => c.name)).toEqual([
      "Lena",
      "Nina",
      "Tom",
    ]);
    expect(listLoans(h.db, "lent").items).toContainEqual(
      expect.objectContaining({
        id: loanId,
        contact: expect.objectContaining({ name: "Nina" }),
      }),
    );
  });

  test("keeps a held finish on the last page when only progress changed", async () => {
    const h = await setup();
    const bookId = h.books.hobbit;
    await ok(
      h.member.api.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status: "reading", date: "2026-11-10" },
      }),
    );
    await expectSynced(h);
    finishBook(h.db, h.actor, { bookId: h.books.dune, date: "2026-11-20" });
    await ok(
      h.member.api.reading.books[":bookId"].progress.$post({
        param: { bookId },
        json: { date: "2026-11-20", page: 50 },
      }),
    );
    h.net.fault = (request) => (isQueued(request) ? 503 : undefined);

    expect(await sync(h.db, h.server)).toEqual({ status: "held" });
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current).toEqual(
      expect.objectContaining({ status: "read", page: 600 }),
    );
  });

  test("leaves a change that no longer fits for the server to judge", async () => {
    const h = await setup();
    h.net.fault = async (request) => {
      if (pathOf(request) !== "/api/v1/sync/pull") return undefined;
      h.net.fault = () => undefined;
      setReadingStatus(h.db, h.actor, {
        bookId: h.books.letters,
        status: "want",
        date: "2026-11-20",
      });
      await ok(
        h.admin.api.books[":id"].copies[":copyId"].$delete({
          param: { id: h.books.letters, copyId: h.copies.letters },
        }),
      );
      return undefined;
    };

    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(getMyReading(h.db, h.admin.id, h.books.letters)).toBeNull();
    expect(queue(h)).toEqual([{ kind: "status", state: "waiting" }]);

    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({
        book: { id: h.books.letters, title: "Letters" },
        error: expect.objectContaining({ code: "not_found" }),
      }),
    ]);
  });
});

describe("the order of the books someone wants to read", () => {
  test("of two phones: the later one puts its book beside the neighbour it chose", async () => {
    const h = await setupWanting();
    const { momo: a, hobbit: b, letters: c, emma } = h.books;
    setReadingStatus(h.db, h.actor, {
      bookId: emma,
      status: "want",
      date: "2026-11-20",
    });
    await expectSynced(h);
    const second = localCopy();
    await pullInto(second, h.admin.api);
    expect(h.wanted()).toEqual([emma, c, b, a]);

    moveWanted(h.db, h.actor, { bookId: a, beside: { before: b } });
    moveWanted(second, h.actor, { bookId: b, beside: { before: emma } });
    expect(h.wanted()).toEqual([emma, c, a, b]);
    expect(h.wanted(second)).toEqual([b, emma, c, a]);

    expect(await sync(second, h.server)).toEqual({ status: "synced" });
    await expectSynced(h);
    expect(h.wanted()).toEqual([a, b, emma, c]);
    expect(await sync(second, h.server)).toEqual({ status: "synced" });
    expect(h.wanted(second)).toEqual([a, b, emma, c]);
  });

  test("is the server's again when the neighbour is no longer wanted there", async () => {
    const h = await setupWanting();
    const { momo: a, hobbit: b, letters: c } = h.books;
    moveWanted(h.db, h.actor, { bookId: a, beside: { before: c } });
    await ok(
      h.admin.api.reading.books[":bookId"].finish.$post({
        param: { bookId: c },
        json: { date: "2026-11-18" },
      }),
    );
    await ok(
      h.admin.api.reading.books[":bookId"]["want-place"].$put({
        param: { bookId: b },
        json: { after: a },
      }),
    );

    await expectSynced(h);
    expect(h.wanted()).toEqual([a, b]);
    expect(listRefused(h.db)).toEqual([]);
  });

  test("forgets the move of a book that was removed or refused", async () => {
    const h = await setupWanting();
    const { momo: a, hobbit: b, letters: c, emma } = h.books;
    const remove = (bookId: string) =>
      ok(
        h.admin.api.books.remove.$post({
          json: { bookIds: [bookId] },
        }),
      );
    moveWanted(h.db, h.actor, { bookId: a, beside: { before: c } });
    setReadingStatus(h.db, h.actor, {
      bookId: emma,
      status: "want",
      date: "2026-11-20",
    });
    moveWanted(h.db, h.actor, { bookId: emma, beside: { after: c } });
    await remove(a);
    await remove(emma);

    await expectSynced(h);
    expect(h.wanted()).toEqual([c, b]);
    expect(listRefused(h.db).map((change) => change.kind)).toEqual(["status"]);
  });

  test("goes past a book whose clearing can still be undone", async () => {
    const h = await setupWanting();
    const { momo: a, hobbit: b, letters: c } = h.books;
    // The rows are c and a, and "Later" puts c after a.
    expect(h.wanted()).toEqual([c, b, a]);
    moveWanted(h.db, h.actor, { bookId: c, beside: { after: a } });
    await expectSynced(h);
    expect(listRefused(h.db)).toEqual([]);
    expect(h.wanted()).toEqual([b, a, c]);

    await ok(
      h.admin.api.reading.books[":bookId"].$delete({
        param: { bookId: b },
        query: {},
      }),
    );
    await expectSynced(h);
    expect(h.wanted()).toEqual([a, c]);
  });

  test("stays as it was left while the moves cannot be sent", async () => {
    const h = await setupWanting();
    const { momo: a, hobbit: b, letters: c } = h.books;
    moveWanted(h.db, h.actor, { bookId: a, beside: { after: c } });
    moveWanted(h.db, h.actor, { bookId: c, beside: { after: b } });
    const shown: string[][] = [];
    const stop = subscribe(() => shown.push(h.wanted()));

    h.net.fault = (request) => (isQueued(request) ? 503 : undefined);
    expect(await sync(h.db, h.server)).toEqual({ status: "held" });
    let sent = 0;
    h.net.fault = (request) =>
      isQueued(request) && ++sent === 1 ? "drop" : undefined;
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + holdBackMs(1));
      expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
      vi.setSystemTime(Date.now() + holdBackMs(1));
      await expectSynced(h);
    } finally {
      vi.useRealTimers();
      stop();
    }
    expect(shown.length).toBeGreaterThan(0);
    for (const order of shown) expect(order).toEqual([a, b, c]);
  });

  test("stays when a pull on its way knew nothing of the moves", async () => {
    const h = await setupWanting();
    await expectSynced(h);
    const { momo: a, hobbit: b, letters: c } = h.books;
    h.net.fault = async (request) => {
      if (pathOf(request) !== "/api/v1/sync/pull") return undefined;
      h.net.fault = () => undefined;
      // It brings the people, and leaves out the reading as unchanged.
      await ok(h.member.api.contacts.$post({ json: { name: "Tom" } }));
      moveWanted(h.db, h.actor, { bookId: a, beside: { after: c } });
      moveWanted(h.db, h.actor, { bookId: c, beside: { after: b } });
      return undefined;
    };

    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(listContacts(h.db).map((person) => person.name)).toContain("Tom");
    expect(h.wanted()).toEqual([a, b, c]);
    await expectSynced(h);
    expect(h.wanted()).toEqual([a, b, c]);
  });

  test("waits for a server that knows it", async () => {
    const h = await setupWanting();
    const { momo: a, hobbit: b, letters: c } = h.books;
    const before = {
      ...h.server,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const res = await h.net.fetch(request);
        if (pathOf(request) !== "/api/v1/instance") return res;
        const { capabilities, ...info } = await res.json();
        const { wantOrder: _, ...older } = capabilities;
        return Response.json({ ...info, capabilities: older });
      },
    };
    moveWanted(h.db, h.actor, { bookId: a, beside: { before: c } });
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.dune,
      status: "abandoned",
      date: "2026-11-20",
    });

    expect(await sync(h.db, before)).toEqual({ status: "synced" });
    expect(syncState(h.db).wantOrder).toBe(false);
    expect(queue(h)).toEqual([{ kind: "wantPlace", state: "waiting" }]);
    expect(h.net.reached.filter((r) => r.endsWith("/want-place"))).toEqual([]);

    await expectSynced(h);
    expect(syncState(h.db).wantOrder).toBe(true);
    expect(h.wanted()).toEqual([a, c, b]);
  });
});

describe("a run that stops", () => {
  test("on a network failure or 401 keeps the queue in order", async () => {
    const h = await setup();
    const { db, actor } = h;
    setReadingStatus(db, actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    logProgress(db, actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });
    lendCopy(db, actor, {
      copyId: h.copies.letters,
      contact: { id: h.lena },
      startedOn: "2026-11-20",
    });

    h.net.fault = (request) =>
      pathOf(request).endsWith("/progress") ? "fail" : undefined;
    expect(await sync(db, h.server)).toEqual({ status: "offline" });
    const left = [
      { kind: "progress", state: "waiting" },
      { kind: "lend", state: "waiting" },
    ];
    expect(queue(h)).toEqual(left);

    h.net.fault = (request) => (isQueued(request) ? 401 : undefined);
    expect(await sync(db, h.server)).toEqual({ status: "signed-out" });
    expect(queue(h)).toEqual(left);
    expect(queuedReached(h)).toHaveLength(1);
    expect(getMyReading(db, h.admin.id, h.books.dune)?.current?.page).toBe(200);
    expect(
      db
        .select({
          attempts: queuedChange.attempts,
          failures: queuedChange.failures,
          sending: queuedChange.sending,
        })
        .from(queuedChange)
        .all(),
    ).toEqual([
      { attempts: 2, failures: 0, sending: false },
      { attempts: 0, failures: 0, sending: false },
    ]);

    await expectSynced(h);
  });

  test("on a server error holds the change and those after it back, but pulls", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      let now = Date.parse("2026-11-20T10:00:00Z");
      vi.setSystemTime(now);
      const h = await setup();
      const { db, actor } = h;
      logProgress(db, actor, {
        bookId: h.books.dune,
        date: "2026-11-20",
        page: 200,
      });
      lendCopy(db, actor, {
        copyId: h.copies.letters,
        contact: { id: h.lena },
        startedOn: "2026-11-20",
      });
      await ok(
        h.admin.api.reading.books[":bookId"].$put({
          param: { bookId: h.books.momo },
          json: { status: "want", date: "2026-11-19" },
        }),
      );
      const failing = [503, 429, 403, 500];
      h.net.fault = (request) =>
        pathOf(request).endsWith("/progress") ? failing[0] : undefined;

      expect(await sync(db, h.server)).toEqual({ status: "held" });
      expect(queue(h)).toEqual([
        { kind: "progress", state: "waiting" },
        { kind: "lend", state: "waiting" },
      ]);
      expect(getMyReading(db, h.admin.id, h.books.momo)?.current?.status).toBe(
        "want",
      );
      expect(getMyReading(db, h.admin.id, h.books.dune)?.current?.page).toBe(
        200,
      );
      expect(queuedReached(h)).toEqual([]);

      // Within the hold-back nothing is sent, not even what follows.
      h.net.fault = () => undefined;
      expect(await sync(db, h.server)).toEqual({ status: "held" });
      expect(queuedReached(h)).toEqual([]);

      // A proxy's 403 is an error that may pass, like a 5xx.
      for (const [i, status] of failing.slice(1).entries()) {
        now += holdBackMs(i + 1);
        vi.setSystemTime(now);
        h.net.fault = (request) =>
          pathOf(request).endsWith("/progress") ? status : undefined;
        expect(await sync(db, h.server)).toEqual({ status: "held" });
      }
      expect(listStuck(db)).toEqual([
        expect.objectContaining({
          kind: "progress",
          page: 200,
          failures: 4,
          error: { code: "test", message: "Answered by the test" },
        }),
      ]);
      expect(listRefused(db)).toEqual([]);

      now += holdBackMs(4);
      vi.setSystemTime(now);
      await expectSynced(h);
      expect(listStuck(db)).toEqual([]);
      expect(queuedReached(h)).toEqual([
        `POST /api/v1/reading/books/${h.books.dune}/progress`,
        "POST /api/v1/loans/lent",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  describe.each<[string, () => Response]>([
    [
      "a plain-text 404",
      () => new Response("404 page not found\n", { status: 404 }),
    ],
    [
      "an HTML 200",
      () =>
        new Response("<!doctype html><title>Sign in</title>", {
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
    ],
  ])("on %s from a proxy keeps", (_, answer) => {
    test.each<[string, (h: Household) => unknown]>([
      [
        "a change made by hand",
        (h) =>
          finishBook(h.db, h.actor, {
            bookId: h.books.dune,
            date: "2026-11-20",
          }),
      ],
      [
        "the removal of an entry",
        (h) =>
          removeProgress(h.db, h.actor, {
            bookId: h.books.dune,
            progressId:
              getMyReading(h.db, h.admin.id, h.books.dune)?.current?.entries[0]
                ?.id ?? "",
          }),
      ],
      [
        "the reader's progress",
        (h) =>
          logPageReached(h.db, h.actor, {
            bookId: h.books.dune,
            date: "2026-11-20",
            page: 200,
          }),
      ],
    ])("%s, and sends it later", async (_, make) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(Date.parse("2026-11-20T10:00:00Z"));
        const h = await setup();
        make(h);
        const waiting = queue(h);
        const shown = tablesOf(h.db);

        h.net.fault = (request) => (isQueued(request) ? answer() : undefined);
        expect(await sync(h.db, h.server)).toEqual({ status: "held" });
        expect(queue(h)).toEqual(waiting);
        expect(tablesOf(h.db)).toEqual(shown);

        vi.setSystemTime(Date.now() + holdBackMs(1));
        await expectSynced(h);
        expect(listRefused(h.db)).toEqual([]);
        expect(queuedReached(h)).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  test("a stuck change can be tried again by hand", async () => {
    const h = await setup();
    const { db, actor } = h;
    setReadingStatus(db, actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    db.update(queuedChange)
      .set({ failures: stuckAfter, lastAttemptAt: Date.now() })
      .where(eq(queuedChange.seq, queuedSeqs(h)[0] ?? 0))
      .run();
    expect(await sync(db, h.server)).toEqual({ status: "held" });
    const [stuck] = listStuck(db);

    retryStuck(db, stuck?.id ?? 0);
    expect(listStuck(db)).toEqual([]);
    expect(queue(h)).toEqual([{ kind: "status", state: "waiting" }]);

    await expectSynced(h);
    expect(queue(h)).toEqual([]);
  });

  // The number of a change sent while the question was open can be a new one's.
  test("keeps a change that is not stuck", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    discardStuck(h.db, queuedSeqs(h)[0] ?? 0);
    expect(queue(h)).toEqual([{ kind: "status", state: "waiting" }]);
  });

  test("a stuck change can be discarded, with what builds on it", async () => {
    const h = await setup();
    const { db, actor } = h;
    setReadingStatus(db, actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    logProgress(db, actor, {
      bookId: h.books.momo,
      date: "2026-11-20",
      page: 30,
      pageCount: 300,
    });
    setReadingStatus(db, actor, {
      bookId: h.books.letters,
      status: "want",
      date: "2026-11-20",
    });
    db.update(queuedChange)
      .set({ failures: stuckAfter, lastAttemptAt: Date.now() })
      .where(eq(queuedChange.seq, queuedSeqs(h)[0] ?? 0))
      .run();
    expect(await sync(db, h.server)).toEqual({ status: "held" });
    const [stuck] = listStuck(db);
    expect(stuck).toEqual(
      expect.objectContaining({ kind: "status", status: "reading" }),
    );

    discardStuck(db, stuck?.id ?? 0);
    expect(listStuck(db)).toEqual([]);
    expect(listRefused(db)).toEqual([
      expect.objectContaining({
        kind: "progress",
        page: 30,
        error: expect.objectContaining({ code: dependsOnRefused }),
      }),
    ]);
    expect(queue(h)).toEqual([
      { kind: "progress", state: "refused" },
      { kind: "status", state: "waiting" },
    ]);

    await expectSynced(h);
    expect(queuedReached(h)).toEqual([
      `PUT /api/v1/reading/books/${h.books.letters}`,
    ]);
    expect(getMyReading(db, h.admin.id, h.books.momo)?.current).toBeNull();
  });

  test("when the server is unreachable or its pull fails, sends what it can", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/instance" ? "fail" : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(h.net.reached).toEqual([]);

    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/sync/pull" ? 500 : undefined;
    expect(await sync(h.db, h.server)).toEqual({
      status: "server-error",
      httpStatus: 500,
    });
    expect(waitingCount(h.db)).toBe(0);
    expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toEqual(
      expect.objectContaining({ status: "want" }),
    );

    await expectSynced(h);
  });
});

describe("a server that never answers", () => {
  const stalls: [string, (request: Request) => boolean, boolean][] = [
    ["the instance check", (r) => pathOf(r) === "/api/v1/instance", true],
    ["a queued change", (r) => isQueued(r), true],
    ["the pull", (r) => pathOf(r) === "/api/v1/sync/pull", false],
  ];

  test.each(stalls)(
    "on %s ends the run offline and keeps the queue",
    async (_name, stalled, keepsQueue) => {
      const h = await setup();
      setReadingStatus(h.db, h.actor, {
        bookId: h.books.momo,
        status: "want",
        date: "2026-11-20",
      });
      logProgress(h.db, h.actor, {
        bookId: h.books.dune,
        date: "2026-11-20",
        page: 200,
      });
      const waiting = queue(h);
      const server = { ...h.server, timeoutMs: 50 };

      h.net.fault = (request) => (stalled(request) ? "hang" : undefined);
      const started = Date.now();
      expect(await sync(h.db, server)).toEqual({ status: "offline" });
      expect(Date.now() - started).toBeLessThan(5_000);
      expect(syncState(h.db).offline).toBe(true);
      expect(queue(h)).toEqual(keepsQueue ? waiting : []);

      await expectSynced(h);
    },
  );
});

describe("sync formats", () => {
  test("sends and pulls nothing when the server does not offer the app's format", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    const offering = (syncFormats?: number[]) => ({
      ...h.server,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        return pathOf(request) === "/api/v1/instance"
          ? Response.json({
              setupRequired: false,
              version: "1.0.0",
              syncFormats,
            })
          : h.net.fetch(request);
      },
    });

    expect(await sync(h.db, offering([syncFormat + 1]))).toEqual({
      status: "unsupported",
      update: "app",
    });
    expect(await sync(h.db, offering([oldestSyncFormat - 1]))).toEqual({
      status: "unsupported",
      update: "server",
    });
    expect(await sync(h.db, offering(undefined))).toEqual({
      status: "unsupported",
      update: "server",
    });
    expect(await sync(h.db, offering([]))).toEqual({
      status: "unsupported",
      update: "server",
    });
    expect(h.net.reached).toEqual([]);

    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });
    expect(waitingCount(h.db)).toBe(2);
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current?.page).toBe(
      200,
    );
    await expectSynced(h);
  });
  test("syncs a server that knows no narrators, and loads them once it does", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const h = await setup();
      let formats = [oldestSyncFormat];
      const server = {
        ...h.server,
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const request = new Request(input, init);
          return pathOf(request) === "/api/v1/instance"
            ? Response.json({
                setupRequired: false,
                version: "0.8.4",
                syncFormats: formats,
                capabilities: {},
              })
            : h.net.fetch(request);
        },
      };
      await ok(
        h.admin.api.books[":id"].$patch({
          param: { id: h.books.dune },
          json: { narrators: ["Anna Thalbach", "Jan Weiler"] },
        }),
      );
      const narrators = () => getBook(h.db, h.books.dune)?.narrators;
      const other = localCopy();

      expect(await sync(other, server)).toEqual({ status: "synced" });
      expect(syncState(other).format).toBe(oldestSyncFormat);
      expect(getBook(other, h.books.dune)?.narrators).toEqual([]);
      expect(libraryFacets(other, h.admin.id).narrator.options).toEqual([]);

      expect(await sync(h.db, server)).toEqual({ status: "synced" });
      expect(narrators()).toEqual([]);
      formats = [oldestSyncFormat, syncFormat];
      vi.setSystemTime(Date.now() + instanceCacheTtlMs);
      expect(await sync(h.db, server)).toEqual({ status: "synced" });
      expect(narrators()).toEqual(["Anna Thalbach", "Jan Weiler"]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("syncs a server that knows no read formats, and loads them once it does", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const app = createTestApp();
      const h = await queueHousehold(app);
      let formats = [oldestSyncFormat, narratorsFormat];
      const server = {
        ...h.server,
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const request = new Request(input, init);
          return pathOf(request) === "/api/v1/instance"
            ? Response.json({
                setupRequired: false,
                version: "1.1.0",
                syncFormats: formats,
                capabilities: {},
              })
            : h.net.fetch(request);
        },
      };
      app.db.$client.prepare("update reading set format = 'print'").run();
      const formatOfDune = () =>
        h.db
          .select({ format: reading.format })
          .from(reading)
          .where(eq(reading.bookId, h.books.dune))
          .get()?.format;

      expect(await sync(h.db, server)).toEqual({ status: "synced" });
      expect(syncState(h.db).format).toBe(narratorsFormat);
      expect(formatOfDune()).toBeNull();
      formats = [narratorsFormat, syncFormat];
      vi.setSystemTime(Date.now() + instanceCacheTtlMs);
      expect(await sync(h.db, server)).toEqual({ status: "synced" });
      expect(formatOfDune()).toBe("print");
    } finally {
      vi.useRealTimers();
    }
  });

  test("shows covers without a tone from a server that sends none, and loads the tones once it does", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const h = await setup();
      let formats = [8, 9, 10];
      const server = {
        ...h.server,
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const request = new Request(input, init);
          return pathOf(request) === "/api/v1/instance"
            ? Response.json({
                setupRequired: false,
                version: "1.2.1",
                syncFormats: formats,
                capabilities: {},
              })
            : h.net.fetch(request);
        },
      };
      await addCover(h.admin.api, h.books.dune, "green");
      const coverOfDune = () => getBook(h.db, h.books.dune)?.coverUrl ?? null;

      expect(await sync(h.db, server)).toEqual({ status: "synced" });
      expect(syncState(h.db).format).toBe(10);
      expect(coverOfDune()).toContain("/cover?v=");
      expect(toneOf(coverOfDune())).toBeNull();
      formats = [8, 9, 10, 11];
      vi.setSystemTime(Date.now() + instanceCacheTtlMs);
      expect(await sync(h.db, server)).toEqual({ status: "synced" });
      expect(toneOf(coverOfDune())).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test("keeps the library readable after an app update the server does not speak yet", async () => {
    const h = await setup();
    const titles = () =>
      h.db
        .select({ title: book.title })
        .from(book)
        .orderBy(asc(book.title))
        .all()
        .map((row) => row.title);
    const before = titles();
    // The update adds a column, and its server offers only the older format.
    h.db.run(sql`drop index "book_series_id_idx"`);
    h.db.run(sql`alter table "book" drop column "series_position"`);
    h.db
      .update(meta)
      .set({ value: "tables of an older app" })
      .where(eq(meta.key, "schema"))
      .run();
    prepareLocalDb(h.db);
    const older = {
      ...h.server,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        return pathOf(request) === "/api/v1/instance"
          ? Response.json({
              setupRequired: false,
              version: "1.0.0",
              syncFormats: [oldestSyncFormat - 1],
            })
          : h.net.fetch(request);
      },
    };

    expect(await sync(h.db, older)).toEqual({
      status: "unsupported",
      update: "server",
    });
    expect(hasLoaded(h.db)).toBe(true);
    expect(titles()).toEqual(before);
    expect(librarySummary(h.db).books).toBe(4);
    expect(getBook(h.db, h.books.dune)?.title).toBe("Dune");
    expect(getMyReading(h.db, h.admin.id, h.books.dune)?.current?.page).toBe(
      100,
    );

    await expectSynced(h);
  });
});

describe("the queue and the copy", () => {
  test("the queue survives when a new app changes the copy", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    lendCopy(h.db, h.actor, {
      copyId: h.copies.momo,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
    });
    h.db
      .update(meta)
      .set({ value: "tables of an older app" })
      .where(eq(meta.key, "schema"))
      .run();

    prepareLocalDb(h.db);
    expect(librarySummary(h.db).books).toBe(4);
    expect(waitingCount(h.db)).toBe(2);

    await expectSynced(h);
    expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toEqual(
      expect.objectContaining({ status: "reading", startedOn: "2026-11-20" }),
    );
  });

  test("a wipe empties the queue and the copy", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });

    wipe(h.db);
    expect(queue(h)).toEqual([]);
    expect(Object.values(tablesOf(h.db)).flat()).toEqual([]);
    expect(pullRequest(h.db).have).toEqual({});

    prepareLocalDb(h.db);
    await expectSynced(h);
  });

  test("a wipe during a run stops it before it writes", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    h.net.fault = (request) => {
      if (isQueued(request)) wipe(h.db);
      return undefined;
    };

    expect(await sync(h.db, h.server)).toEqual({ status: "signed-out" });
    expect(queue(h)).toEqual([]);
    expect(Object.values(tablesOf(h.db)).flat()).toEqual([]);
  });
});

describe("what the runs found", () => {
  test("is kept with the copy until the copy is emptied", async () => {
    const h = await setup();
    const unknown = {
      offline: false,
      update: null,
      syncedAt: null,
      buyLink: false,
      wishlistSharing: false,
      wishlistLinks: false,
      format: oldestSyncFormat,
      marks: false,
      highlights: false,
      playerSettings: false,
      transcripts: false,
      readFormat: false,
      revokeKeys: false,
      coversByTitle: false,
      reopenKeepsReview: false,
      wantOrder: false,
      compareDetails: false,
    };
    expect(syncState(h.db)).toEqual(unknown);

    const before = Date.now();
    await expectSynced(h);
    const { syncedAt } = syncState(h.db);
    expect(syncedAt).toBeGreaterThanOrEqual(before);
    expect(syncState(h.db)).toEqual({
      offline: false,
      update: null,
      syncedAt,
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      format: syncFormat,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });

    h.net.fault = () => "fail";
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(syncState(h.db)).toEqual({
      offline: true,
      update: null,
      syncedAt,
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      format: syncFormat,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });
    prepareLocalDb(h.db);
    expect(syncState(h.db)).toEqual({
      offline: true,
      update: null,
      syncedAt,
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      format: syncFormat,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });

    const offeringNewerFormat = {
      ...h.server,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        return pathOf(request) === "/api/v1/instance"
          ? Response.json({
              setupRequired: false,
              version: "2.0.0",
              syncFormats: [syncFormat + 1],
            })
          : h.net.fetch(request);
      },
    };
    await sync(h.db, offeringNewerFormat);
    expect(syncState(h.db)).toEqual({
      offline: false,
      update: "app",
      syncedAt,
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      format: syncFormat,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });
    await sync(h.db, h.server);
    expect(syncState(h.db)).toEqual({
      offline: true,
      update: "app",
      syncedAt,
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      format: syncFormat,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });

    h.net.fault = (request) =>
      pathOf(request) === "/api/v1/sync/pull" ? 500 : undefined;
    await sync(h.db, h.server);
    expect(syncState(h.db)).toEqual({
      offline: false,
      update: null,
      syncedAt,
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      format: syncFormat,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });

    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    h.net.fault = (request) => (isQueued(request) ? "fail" : undefined);
    await sync(h.db, h.server);
    expect(syncState(h.db)).toEqual({
      offline: true,
      update: null,
      syncedAt,
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      format: syncFormat,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });

    await expectSynced(h);
    expect(syncState(h.db)).toEqual({
      offline: false,
      update: null,
      syncedAt: expect.any(Number),
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      format: syncFormat,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });
    expect(syncState(h.db).syncedAt).toBeGreaterThanOrEqual(syncedAt ?? 0);

    wipe(h.db);
    expect(syncState(h.db)).toEqual(unknown);
  });
  test("leaves the buy link off when the server does not offer it", async () => {
    const h = await setup();
    await expectSynced(h);
    expect(syncState(h.db).buyLink).toBe(true);

    const withoutBuyLink = {
      ...h.server,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const res = await h.net.fetch(request);
        if (pathOf(request) !== "/api/v1/instance") return res;
        const info = (await res.json()) as object;
        return Response.json({ ...info, capabilities: { buyLink: false } });
      },
    };
    await sync(h.db, withoutBuyLink);
    expect(syncState(h.db).buyLink).toBe(false);
    // As a server from before wishlists could be shared.
    expect(syncState(h.db).wishlistSharing).toBe(false);
  });
});

describe("wishlist links an admin turned off", () => {
  // Without the cached answer to `/instance`, as a quarter of an hour later.
  const later = (h: Household) => ({
    ...h.server,
    fetch: (input: RequestInfo | URL, init?: RequestInit) =>
      h.net.fetch(new Request(input, init)),
  });

  test("are known after a sync, apart from sharing itself", async () => {
    const h = await setup();
    await expectSynced(h);
    expect(syncState(h.db).wishlistLinks).toBe(true);

    for (const enabled of [false, true]) {
      const set = await h.admin.api.reading["wishlist-link"].setting.$put({
        json: { enabled },
      });
      expect(set.status).toBe(204);
      await sync(h.db, later(h));
      expect(syncState(h.db)).toMatchObject({
        wishlistSharing: true,
        wishlistLinks: enabled,
      });
    }
  });

  test("are refused to a phone that does not know yet", async () => {
    const h = await setup();
    await h.admin.api.reading["wishlist-link"].setting.$put({
      json: { enabled: false },
    });
    const res = await h.admin.api.reading["wishlist-link"].$get();
    const { error } = (await res.json()) as unknown as {
      error: { code: string };
    };
    expect(linksAreOff(true, undefined, error.code)).toBe(true);
    expect(linksAreOff(true, undefined, "internal")).toBe(false);
    expect(linksAreOff(false)).toBe(true);
  });
});

describe("overlapping runs", () => {
  test("send nothing twice and pull once more", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });
    lendCopy(h.db, h.actor, {
      copyId: h.copies.letters,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
    });

    const runs = await Promise.all([
      sync(h.db, h.server),
      sync(h.db, h.server),
      sync(h.db, h.server),
    ]);
    expect(runs).toEqual(Array(3).fill({ status: "synced" }));
    expect(queuedReached(h)).toEqual([
      `PUT /api/v1/reading/books/${h.books.momo}`,
      `POST /api/v1/reading/books/${h.books.dune}/progress`,
      "POST /api/v1/loans/lent",
    ]);
    expect(h.net.reached.filter((r) => r.endsWith("/sync/pull"))).toHaveLength(
      2,
    );
    await expectSynced(h);
  });

  /** Holds the first pull open; `release` lets it through. */
  function holdFirstPull(h: Household) {
    let release = () => {};
    let reachPull = () => {};
    const reached = new Promise<void>((resolve) => (reachPull = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    let held = false;
    h.net.fault = async (request) => {
      if (pathOf(request) !== "/api/v1/sync/pull" || held) return undefined;
      held = true;
      reachPull();
      await gate;
      return undefined;
    };
    return { release, reached };
  }

  const instanceRequests = (h: Household) =>
    h.net.reached.filter((r) => r.endsWith("/api/v1/instance")).length;

  test("send a change queued during a run with a further run", async () => {
    const h = await setup();
    const pull = holdFirstPull(h);
    const order: string[] = [];
    const first = sync(h.db, h.server).then((r) => {
      order.push("first");
      return r;
    });
    await pull.reached;

    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "want",
      date: "2026-11-20",
    });
    const second = sync(h.db, h.server).then((r) => {
      order.push("second");
      return r;
    });
    expect(queuedReached(h)).toEqual([]);

    pull.release();
    expect(await first).toEqual({ status: "synced" });
    expect(await second).toEqual({ status: "synced" });
    expect(order).toEqual(["first", "second"]);
    expect(queuedReached(h)).toEqual([
      `PUT /api/v1/reading/books/${h.books.momo}`,
    ]);
    expect(waitingCount(h.db)).toBe(0);
    await expectSynced(h);
  });

  test("share one further run between all calls during a run", async () => {
    const h = await setup();
    const pull = holdFirstPull(h);
    const first = sync(h.db, h.server);
    await pull.reached;
    const during = [
      sync(h.db, h.server),
      sync(h.db, h.server),
      sync(h.db, h.server),
    ];
    pull.release();

    expect(await Promise.all([first, ...during])).toEqual(
      Array(4).fill({ status: "synced" }),
    );
    expect(h.net.reached.filter((r) => r.endsWith("/sync/pull"))).toHaveLength(
      2,
    );
    expect(instanceRequests(h)).toBe(1);
  });

  test("caches /instance across foreground syncs and refreshes on expiry or format error", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      let now = Date.parse("2026-12-14T08:00:00Z");
      vi.setSystemTime(now);
      const h = await setup();

      await expectSynced(h);
      expect(instanceRequests(h)).toBe(1);

      // Subsequent syncs in the same session skip /instance.
      await expectSynced(h);
      await expectSynced(h);
      expect(instanceRequests(h)).toBe(1);

      // After TTL elapses, /instance is checked again.
      now += instanceCacheTtlMs;
      vi.setSystemTime(now);
      await expectSynced(h);
      expect(instanceRequests(h)).toBe(2);

      // If /sync/pull suddenly reports sync_format_unsupported, /instance is re-checked.
      h.net.fault = (request) => {
        if (pathOf(request) === "/api/v1/sync/pull") {
          return Response.json(
            {
              error: {
                code: "sync_format_unsupported",
                message: "Unsupported",
              },
            },
            { status: 400 },
          );
        }
        if (pathOf(request) === "/api/v1/instance") {
          return Response.json({
            setupRequired: false,
            version: "2.0.0",
            syncFormats: [syncFormat + 1],
          });
        }
        return undefined;
      };
      expect(await sync(h.db, h.server)).toEqual({
        status: "unsupported",
        update: "app",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test("fail on a pull that names an unsafe file, keeping the copy and what waits", async () => {
    const h = await setup();
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { id: h.lena },
      startedOn: "2026-11-03",
    });
    h.net.fault = (request) => {
      if (pathOf(request) === "/api/v1/sync/pull") {
        return Response.json({
          format: syncFormat,
          tables: {
            bookFile: {
              hash: "new",
              columns: ["id", "format"],
              rows: [["../x", "epub"]],
            },
          },
        });
      }
      // The change stays waiting, as behind a proxy's error.
      return isQueued(request)
        ? new Response(null, { status: 502 })
        : undefined;
    };
    const before = [tablesOf(h.db), pullRequest(h.db)];

    expect(await sync(h.db, h.server)).toEqual({
      status: "server-error",
      httpStatus: 200,
    });
    expect([tablesOf(h.db), pullRequest(h.db)]).toEqual(before);
    expect(waitingCount(h.db)).toBe(1);
  });

  test("do not start a further run asked for before a wipe", async () => {
    const h = await setup();
    const pull = holdFirstPull(h);
    const first = sync(h.db, h.server);
    await pull.reached;
    const second = sync(h.db, h.server);
    wipe(h.db);
    pull.release();

    expect(await first).toEqual({ status: "signed-out" });
    expect(await second).toEqual({ status: "signed-out" });
    expect(instanceRequests(h)).toBe(1);
  });

  test("uses the latest server address for a queued further run", async () => {
    const h = await setup();
    const pull = holdFirstPull(h);
    const first = sync(h.db, h.server);
    await pull.reached;

    const unreachableServer = {
      ...h.server,
      fetch: (() => Promise.reject(new Error("down"))) as typeof fetch,
    };
    const queuedOld = sync(h.db, unreachableServer);
    const queuedNew = sync(h.db, h.server);
    pull.release();

    expect(await first).toEqual({ status: "synced" });
    expect(await queuedOld).toEqual({ status: "synced" });
    expect(await queuedNew).toEqual({ status: "synced" });
  });

  test("do not stay stuck after a run that rejects", async () => {
    const h = await setup();
    const pull = holdFirstPull(h);
    const first = sync(h.db, h.server);
    // As a new app version would: the copy is changed when its schema did.
    first.catch(() => {
      h.db.delete(meta).where(eq(meta.key, "schema")).run();
      prepareLocalDb(h.db);
    });
    await pull.reached;
    const second = sync(h.db, h.server);
    // The pull brings this, and finds no table to write it to.
    await ok(
      h.admin.api.reading.books[":bookId"].$put({
        param: { bookId: h.books.momo },
        json: { status: "want", date: "2026-11-19" },
      }),
    );
    h.db.run(sql`drop table reading`);
    pull.release();

    await expect(first).rejects.toThrow();
    expect(await second).toEqual({ status: "synced" });
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
  });
});

describe("another person's copy", () => {
  test("signing in as B on A's database without a session empties the copy and queue before the first run", async () => {
    const h = await setup();
    writeCopyOwner(h.db, { server: h.server.baseUrl, userId: h.admin.id });
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    savePosition(h.db, "file-1", { locator: "a-page", fraction: 0.4 });
    expect(librarySummary(h.db).books).toBeGreaterThan(0);
    expect(waitingCount(h.db)).toBe(1);

    const store = createSessionStore<{ id: string }>({
      read: () => null,
      save: () => {},
      emptyCopy: () => wipe(h.db),
      owner: copyOwnerIn(h.db),
    });
    store.signedIn(h.server.baseUrl, h.member.token, { id: h.member.id });

    expect(librarySummary(h.db).books).toBe(0);
    expect(waitingCount(h.db)).toBe(0);
    expect(h.db.select().from(readingPosition).all()).toEqual([]);

    h.net.reached.length = 0;
    expect(
      await sync(h.db, {
        ...h.server,
        token: h.member.token,
        userId: h.member.id,
      }),
    ).toEqual({ status: "synced" });
    expect(queuedReached(h)).toEqual([]);
    expect(getMyReading(h.db, h.member.id, h.books.momo)?.current).toBeNull();
    expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toBeNull();
  });

  test("a sync run skips and drops queued changes of another user without sending them", async () => {
    const h = await setup();
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
    const memberActor = {
      userId: h.member.id,
      newId: () => crypto.randomUUID(),
    };
    setReadingStatus(h.db, memberActor, {
      bookId: h.books.letters,
      status: "want",
      date: "2026-11-20",
    });

    h.net.reached.length = 0;
    expect(
      await sync(h.db, {
        ...h.server,
        token: h.member.token,
        userId: h.member.id,
      }),
    ).toEqual({ status: "synced" });

    expect(queuedReached(h)).toEqual([
      `PUT /api/v1/reading/books/${h.books.letters}`,
    ]);
    expect(waitingCount(h.db)).toBe(0);
    expect(listRefused(h.db)).toEqual([]);
    expect(getMyReading(h.db, h.admin.id, h.books.momo)?.current).toBeNull();
    expect(getMyReading(h.db, h.member.id, h.books.letters)?.current).toEqual(
      expect.objectContaining({ status: "want" }),
    );
  });
});
