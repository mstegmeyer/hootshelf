import { createTestApp } from "@hootshelf/server/test";
import { describe, expect, test } from "vitest";
import {
  isAt,
  logPlace,
  type Move,
  movePlace,
  type Place,
  undoMove,
} from "./move-place.ts";
import { logProgress, removeProgress, setReadingStatus } from "./queue.ts";
import { waitingCount } from "./queue-list.ts";
import { getMyReading } from "./reading.ts";
import { sync } from "./sync.ts";
import {
  addAudiobooks,
  pullInto,
  queueHousehold,
  tablesOf,
} from "./test/fixture.ts";
import { expectSynced, type Household, setup } from "./test/queue-setup.ts";

const date = "2026-11-20";

/** Dune has 600 pages and is at page 100 since an earlier day. */
const dune = (h: Household) => ({
  move: (to: Place, last: Move | null = null, on = date) =>
    movePlace(h.db, h.actor, { bookId: h.books.dune, date: on, to, last }),
  undo: (move: Move | null) => {
    if (!move) throw new Error("Nothing was moved");
    undoMove(h.db, h.actor, { bookId: h.books.dune, move });
  },
  log: (page: number) =>
    logProgress(h.db, h.actor, { bookId: h.books.dune, date, page }),
  pages: () =>
    getMyReading(h.db, h.admin.id, h.books.dune)?.current?.entries.map(
      (entry) => entry.page,
    ),
  days: () =>
    getMyReading(h.db, h.admin.id, h.books.dune)?.current?.entries.map(
      (entry) => `${entry.date}:${entry.page}`,
    ),
});

describe("moving the place", () => {
  test("logs it for the day, and undoing leaves the copy as it was", async () => {
    const h = await setup();
    const { move, undo, pages } = dune(h);
    const before = tablesOf(h.db);
    const moved = move({ page: 130 });
    expect(pages()).toEqual([130, 100]);
    undo(moved);
    expect(tablesOf(h.db)).toEqual(before);
    expect(waitingCount(h.db)).toBe(0);
  });

  test("again while it can be undone keeps one entry, further on or back", async () => {
    const h = await setup();
    const { move, pages } = dune(h);
    const first = move({ page: 130 });
    const second = move({ page: 150 }, first);
    expect(pages()).toEqual([150, 100]);
    move({ page: 140 }, second);
    expect(pages()).toEqual([140, 100]);
    expect(waitingCount(h.db)).toBe(1);
    await expectSynced(h);
    expect(pages()).toEqual([140, 100]);
  });

  test("again and undoing goes to the place before the last move", async () => {
    const h = await setup();
    const { move, undo, pages } = dune(h);
    const first = move({ page: 130 });
    undo(move({ page: 150 }, first));
    expect(pages()).toEqual([130, 100]);
    expect(waitingCount(h.db)).toBe(1);
  });

  test("back to where it was leaves no entry, and undoing moves it again", async () => {
    const h = await setup();
    const { move, undo, pages } = dune(h);
    const before = tablesOf(h.db);
    const back = move({ page: 100 }, move({ page: 130 }));
    expect(tablesOf(h.db)).toEqual(before);
    expect(waitingCount(h.db)).toBe(0);
    undo(back);
    expect(pages()).toEqual([130, 100]);
  });

  test("again after the offer has ended is an entry of its own", async () => {
    const h = await setup();
    const { move, pages } = dune(h);
    move({ page: 130 });
    move({ page: 150 });
    expect(pages()).toEqual([150, 130, 100]);
  });

  test("back takes the place of what is further on that day, until it is undone", async () => {
    const h = await setup();
    const { move, undo, log, pages } = dune(h);
    log(200);
    log(120);
    const back = move({ page: 150 });
    expect(pages()).toEqual([150, 120, 100]);
    undo(back);
    expect(pages()).toEqual([200, 120, 100]);

    move({ page: 110 }, move({ page: 250 }));
    expect(pages()).toEqual([110, 100]);
    await expectSynced(h);
    expect(pages()).toEqual([110, 100]);
  });

  test("back behind an earlier day leaves that day alone", async () => {
    const h = await setup();
    const { move, days } = dune(h);
    move({ page: 40 });
    expect(days()).toEqual(["2026-11-20:40", "2026-11-02:100"]);
  });

  test("beyond the last page is refused and keeps the move before", async () => {
    const h = await setup();
    const { move, pages } = dune(h);
    const last = move({ page: 130 });
    expect(() => move({ page: 601 }, last)).toThrow(
      expect.objectContaining({ code: "beyond_last_page" }),
    );
    expect(pages()).toEqual([130, 100]);
  });

  test("after the last entry was removed elsewhere logs a new one", async () => {
    const h = await setup();
    const { move, undo, pages } = dune(h);
    const last = move({ page: 130 });
    removeProgress(h.db, h.actor, {
      bookId: h.books.dune,
      progressId: last?.entryId ?? "",
    });
    const next = move({ page: 120 }, last);
    expect(pages()).toEqual([120, 100]);
    undo(next);
    expect(pages()).toEqual([100]);
  });

  test("after the book went on elsewhere keeps the entry of the move before", async () => {
    const h = await setup();
    const { move, log, pages } = dune(h);
    const last = move({ page: 130 });
    log(200);
    move({ page: 250 }, last);
    expect(pages()).toEqual([250, 200, 130, 100]);
  });

  test("again after midnight is an entry of the new day", async () => {
    const h = await setup();
    const { move, undo, days } = dune(h);
    const last = move({ page: 130 }, null, "2026-11-19");
    const next = move({ page: 150 }, last);
    const both = ["2026-11-20:150", "2026-11-19:130", "2026-11-02:100"];
    expect(days()).toEqual(both);
    await expectSynced(h);
    expect(days()).toEqual(both);
    undo(next);
    expect(days()).toEqual(["2026-11-19:130", "2026-11-02:100"]);
  });

  test("and undoing it after midnight goes back to the day of the move", async () => {
    const h = await setup();
    const { move, undo, days } = dune(h);
    const first = move({ page: 130 }, null, "2026-11-19");
    undo(move({ page: 150 }, first, "2026-11-19"));
    expect(days()).toEqual(["2026-11-19:130", "2026-11-02:100"]);
  });

  test("again while the first move is being sent keeps one entry", async () => {
    const h = await setup();
    const { move, undo, pages } = dune(h);
    const first = move({ page: 130 });
    let second: Move | null = null;
    h.net.fault = (request) => {
      if (!second && request.url.endsWith("/progress")) {
        second = move({ page: 120 }, first);
      }
      return undefined;
    };
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(second).not.toBeNull();
    expect(pages()).toEqual([120, 100]);
    await expectSynced(h);
    expect(pages()).toEqual([120, 100]);
    undo(second);
    await expectSynced(h);
    expect(pages()).toEqual([130, 100]);
  });

  test("and undoing it while it is being sent takes it away on the server", async () => {
    const h = await setup();
    const { move, undo, pages } = dune(h);
    const first = move({ page: 130 });
    let undone = false;
    h.net.fault = (request) => {
      if (!undone && request.url.endsWith("/progress")) {
        undone = true;
        undo(first);
      }
      return undefined;
    };
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(undone).toBe(true);
    await expectSynced(h);
    expect(pages()).toEqual([100]);
  });

  test("and undoing it changes all or nothing", async () => {
    const h = await setup();
    const { move, undo, pages } = dune(h);
    const second = move({ page: 150 }, move({ page: 130 }));
    removeProgress(h.db, h.actor, {
      bookId: h.books.dune,
      progressId: second?.entryId ?? "",
    });
    expect(() => undo(second)).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(pages()).toEqual([100]);
  });

  test("and undoing it once the server has it takes it away there too", async () => {
    const h = await setup();
    const { move, undo, pages } = dune(h);
    const first = move({ page: 130 });
    await expectSynced(h);
    const second = move({ page: 120 }, first);
    await expectSynced(h);
    expect(pages()).toEqual([120, 100]);
    undo(second);
    await expectSynced(h);
    expect(pages()).toEqual([130, 100]);
  });

  test("works by time in an audiobook", async () => {
    const server = createTestApp();
    const h = await queueHousehold(server);
    const { only: bookId } = await addAudiobooks(server, h);
    await pullInto(h.db, h.admin.api);
    setReadingStatus(h.db, h.actor, { bookId, status: "reading", date });
    const before = tablesOf(h.db);
    const current = () => getMyReading(h.db, h.admin.id, bookId)?.current;
    const move = movePlace(h.db, h.actor, {
      bookId,
      date,
      to: { time: 5 },
      last: null,
    });
    expect(current()).toEqual(expect.objectContaining({ page: null, time: 5 }));
    if (move) undoMove(h.db, h.actor, { bookId, move });
    expect(tablesOf(h.db)).toEqual(before);
  });
});

test("a place logged for a day takes the place of what is further on that day", async () => {
  const h = await setup();
  const { log, days } = dune(h);
  log(200);
  log(120);
  const at = { bookId: h.books.dune, page: 150 };
  logPlace(h.db, h.actor, { ...at, date });
  expect(days()).toEqual([
    "2026-11-20:150",
    "2026-11-20:120",
    "2026-11-02:100",
  ]);
  logPlace(h.db, h.actor, { ...at, date: "2026-11-10" });
  expect(days()).toContain("2026-11-20:150");
  expect(days()).toHaveLength(4);
});

test("a place is where the book is only in the same unit", () => {
  expect(isAt({ page: 5, time: null }, { page: 5 })).toBe(true);
  expect(isAt({ page: 6, time: null }, { page: 5 })).toBe(false);
  expect(isAt({ page: null, time: 5 }, { time: 5 })).toBe(true);
  expect(isAt({ page: null, time: 5 }, { page: 5 })).toBe(false);
  expect(isAt({ page: null, time: null }, { page: 0 })).toBe(false);
});
