import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { activityCount, listActivity } from "./activity.ts";
import { discardRefused, listRefused, stuckAfter } from "./queue-list.ts";
import { queuedChange } from "./schema.ts";
import { startCheck } from "./shelf-check.ts";
import { buildLibrary, localCopy, pullInto } from "./test/fixture.ts";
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

test("open shelf checks come last, without one whose place is about to go", async () => {
  const library = await buildLibrary(createTestApp());
  const copy = localCopy();
  await pullInto(copy, library.admin.api);
  const { shelf, study } = library.locations;
  startCheck(copy, { locationId: study, inside: false }, 1);
  startCheck(copy, { locationId: shelf, inside: false }, 2);
  keepToAdd(copy, {
    isbn13: "9780441013593",
    destination: { kind: "reading-list" },
    scannedAt: 1,
  });

  const listed = listActivity(copy);
  expect(listed.map((item) => item.kind)).toEqual(["toAdd", "check", "check"]);
  expect(listed[1]).toMatchObject({
    check: { locationId: study, found: 0, total: expect.any(Number) },
  });
  expect(activityCount(copy)).toBe(3);

  const isHeld = (key: string) => key === `place:${study}`;
  expect(listActivity(copy, isHeld)).toHaveLength(2);
  expect(activityCount(copy, isHeld)).toBe(2);
});
