import { afterEach, describe, expect, test, vi } from "vitest";
import {
  editLoan,
  finishBook,
  lendCopy,
  logProgress,
  returnLoan,
  setReadingGoal,
  setReadingStatus,
  setReview,
} from "./queue.ts";
import {
  listRefused,
  queuedNext,
  waitingCount,
  waitingIds,
} from "./queue-list.ts";
import { getMyReading } from "./reading.ts";
import { sync } from "./sync.ts";
import { ok } from "./test/fixture.ts";
import { expectSynced, setup } from "./test/queue-setup.ts";

afterEach(() => {
  vi.useRealTimers();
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
      copies: new Set(),
    });
    await expectSynced(h);
    expect(waitingIds(h.db)).toEqual({
      readings: new Set(),
      progress: new Set(),
      loans: new Set(),
      copies: new Set(),
    });
  });

  test("tells apart what waits since a moment and what came later", async () => {
    const h = await setup();
    const at = (seconds: number) => Date.UTC(2026, 10, 20, 10, 0, seconds);
    const log = (seconds: number, page: number) => {
      vi.useFakeTimers({ toFake: ["Date"], now: at(seconds) });
      return logProgress(h.db, h.actor, {
        bookId: h.books.dune,
        date: "2026-11-20",
        page,
      });
    };
    expect(queuedNext(h.db, at(0), at(9))).toBeNull();
    const first = log(5, 200);
    const second = log(7, 210);

    expect(waitingIds(h.db, at(4), at(9)).progress).toEqual(new Set());
    expect(waitingIds(h.db, at(5), at(9)).progress).toEqual(new Set([first]));
    expect(waitingIds(h.db, at(7), at(9)).progress).toEqual(
      new Set([first, second]),
    );
    expect(waitingCount(h.db, at(4), at(9))).toBe(0);
    expect(waitingCount(h.db, at(5), at(9))).toBe(1);
    expect(waitingCount(h.db, at(7), at(9))).toBe(2);
    expect(waitingCount(h.db)).toBe(2);
    expect(queuedNext(h.db, at(4), at(9))).toBe(at(5));
    expect(queuedNext(h.db, at(5), at(9))).toBe(at(7));
    expect(queuedNext(h.db, at(7), at(9))).toBeNull();
  });

  test("marks what was made before the clock was set back", async () => {
    const h = await setup();
    const at = (hour: number) => Date.UTC(2026, 10, 20, hour);
    vi.useFakeTimers({ toFake: ["Date"], now: at(12) });
    const early = logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 200,
    });

    expect(waitingIds(h.db, at(9), at(10)).progress).toEqual(new Set([early]));
    expect(waitingIds(h.db, at(9), at(12)).progress).toEqual(new Set());
    expect(waitingCount(h.db, at(9), at(10))).toBe(1);
    expect(waitingCount(h.db, at(9), at(12))).toBe(0);
    expect(queuedNext(h.db, at(9), at(10))).toBeNull();
    expect(queuedNext(h.db, at(9), at(12))).toBe(at(12));
  });

  test("lists a refused change with what was typed into it", async () => {
    const h = await setup();
    const bookId = h.books.momo;
    const loanId = h.hobbitLoan;
    const readingId = finishBook(h.db, h.actor, {
      bookId,
      date: "2026-11-20",
      pageCount: 300,
    });
    setReview(h.db, h.actor, {
      bookId,
      readingId,
      rating: 4,
      note: "Time thieves",
    });
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
      dueOn: "2026-12-20",
      note: "With the bookmark",
    });
    editLoan(h.db, h.actor, {
      loanId,
      contact: { id: h.lena },
      startedOn: "2026-10-30",
      dueOn: "2026-12-24",
      note: "Signed copy",
    });
    await ok(
      h.admin.api.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status: "reading", date: "2026-11-19" },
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
    await ok(h.member.api.loans[":id"].$delete({ param: { id: loanId } }));
    await expectSynced(h);

    // No rule of the server refuses these two; a demo account's would.
    logProgress(h.db, h.actor, {
      bookId,
      date: "2026-11-20",
      page: 40,
      pageCount: 300,
    });
    setReadingGoal(h.db, h.actor, { year: 2027, books: 24, pages: null });
    h.net.fault = (request) =>
      /progress|goals/.test(request.url) ? 400 : undefined;
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });

    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({ kind: "finish", pageCount: 300 }),
      expect.objectContaining({
        kind: "review",
        rating: 4,
        note: "Time thieves",
      }),
      expect.objectContaining({
        kind: "lend",
        dueOn: "2026-12-20",
        note: "With the bookmark",
      }),
      expect.objectContaining({
        kind: "editLoan",
        startedOn: "2026-10-30",
        endedOn: null,
        dueOn: "2026-12-24",
        note: "Signed copy",
      }),
      expect.objectContaining({ kind: "progress", pageCount: 300 }),
      expect.objectContaining({ kind: "goal", books: 24, pages: null }),
    ]);
  });

  test("tells a cleared format from one a refused change leaves alone", async () => {
    const h = await setup();
    const bookId = h.books.momo;
    const readingId = finishBook(h.db, h.actor, {
      bookId,
      date: "2026-11-20",
    });
    h.net.fault = (request) =>
      request.url.endsWith("/review") ? 400 : undefined;
    // Sent one by one, as changes made one after the other would be one.
    for (const change of [
      { format: "ebook" as const },
      { format: null },
      { rating: 4 },
    ]) {
      setReview(h.db, h.actor, { bookId, readingId, ...change });
      expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    }

    const [set, cleared, untouched] = listRefused(h.db);
    expect(set).toHaveProperty("format", "ebook");
    expect(cleared).toHaveProperty("format", null);
    expect(untouched).not.toHaveProperty("format");
  });
});
