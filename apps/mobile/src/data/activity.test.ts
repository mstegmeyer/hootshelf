import { expect, test } from "vitest";
import { activityCount, listActivity } from "./activity.ts";
import { discardRefused, listRefused, stuckAfter } from "./queue-list.ts";
import { queuedChange } from "./schema.ts";
import { localCopy } from "./test/fixture.ts";
import { keepToAdd, scanKey, toAddCount } from "./to-add.ts";

const db = localCopy();

function queue(state: "waiting" | "refused", failures: number, year: number) {
  db.insert(queuedChange)
    .values({
      kind: "goal",
      intent: { year, books: 12, pages: null },
      userId: "me",
      tables: [],
      refs: {},
      state,
      queuedAt: year,
      attempts: 1,
      failures,
      sending: false,
    })
    .run();
}

test("lists what needs a look: refused, then stuck, then scans", () => {
  expect(listActivity(db)).toEqual([]);
  expect(activityCount(db)).toBe(0);

  keepToAdd(db, {
    isbn13: "9780441013593",
    destination: { kind: "reading-list" },
    scannedAt: 1,
  });
  queue("waiting", stuckAfter, 2001);
  queue("refused", 0, 2002);
  expect(listActivity(db).map((item) => item.kind)).toEqual([
    "refused",
    "stuck",
    "toAdd",
  ]);
  expect(activityCount(db)).toBe(3);

  // A change that only waits is no activity.
  queue("waiting", stuckAfter - 1, 2003);
  expect(activityCount(db)).toBe(3);

  discardRefused(db, listRefused(db)[0]?.id ?? 0);
  expect(listActivity(db).map((item) => item.kind)).toEqual(["stuck", "toAdd"]);
});

test("a scan held by Remove counts nowhere", () => {
  const before = activityCount(db);
  const waiting = toAddCount(db);
  const seq = keepToAdd(db, {
    isbn13: "9780441172719",
    destination: { kind: "reading-list" },
    scannedAt: 2,
  });
  const isHeld = (key: string) => key === scanKey(seq);
  expect(activityCount(db, isHeld)).toBe(before);
  expect(toAddCount(db, isHeld)).toBe(waiting);
});
