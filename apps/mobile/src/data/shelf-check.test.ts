import { toneOf } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { getBook } from "./library.ts";
import { listRefused, waitingCount } from "./queue-list.ts";
import { copy, emptyLocalDb, prepareLocalDb } from "./schema.ts";
import {
  finishCheck,
  getCheck,
  listChecks,
  moveFromCheck,
  previewCheck,
  recordScan,
  startCheck,
  takeAsSame,
  toggleRow,
  undoMoves,
  unscannedBooks,
} from "./shelf-check.ts";
import { sync } from "./sync.ts";
import { addCover, ok, pullInto } from "./test/fixture.ts";
import { expectSynced, type Household, setup } from "./test/queue-setup.ts";
import { keepToAdd } from "./to-add.ts";
import { subscribe } from "./version.ts";

const isbn = {
  emma: "9780141439587",
  emmaPaperback: "9780141199528",
  faust: "9783150000014",
  eyre: "9780141441146",
  unknown: "9783257229530",
};

/**
 * A room with a shelf, and a study. Emma stands on the shelf, Momo in the
 * room, and so did The Hobbit, lent to Lena; Faust stands in the study.
 */
async function withShelf() {
  const h = await setup();
  const { api } = h.admin;
  const place = async (name: string, parentId?: string) =>
    (await ok(api.locations.$post({ json: { name, parentId } }))).id;
  const room = await place("Living room");
  const shelf = await place("Shelf A", room);
  const study = await place("Study");
  const add = async (
    title: string,
    identifiers: string[],
    json: { copy: { locationId: string } },
  ) =>
    ok(
      api.books.$post({
        json: { title, authors: [], isbns: identifiers, ...json },
      }),
    );
  const emma = await add("Emma", [isbn.emma], { copy: { locationId: shelf } });
  const faust = await add("Faust", [isbn.faust], {
    copy: { locationId: study },
  });
  for (const [id, copyId] of [
    [h.books.momo, h.copies.momo],
    [h.books.hobbit, h.copies.hobbit],
  ] as const) {
    await ok(
      api.books[":id"].copies[":copyId"].$patch({
        param: { id, copyId },
        json: { locationId: room },
      }),
    );
  }
  await pullInto(h.db, api);
  return {
    h,
    room,
    shelf,
    study,
    emma: { id: emma.id, copyId: emma.copies[0]?.id ?? "" },
    faust: { id: faust.id, copyId: faust.copies[0]?.id ?? "" },
  };
}

const rowsOf = (h: Household, locationId: string) =>
  Object.fromEntries(
    (getCheck(h.db, locationId)?.rows ?? []).map((row) => [
      row.book?.title ?? row.key,
      row.settled ? `${row.group}, settled` : row.group,
    ]),
  );
const placeOf = (h: Household, copyId: string) =>
  h.db.select().from(copy).where(eq(copy.id, copyId)).get()?.locationId;

test("the start tells how many books should be there and how many are lent", async () => {
  const { h, room } = await withShelf();
  expect(previewCheck(h.db, room, false)).toEqual({ total: 1, lent: 1 });
  expect(previewCheck(h.db, room, true)).toEqual({ total: 2, lent: 1 });
});

describe("an open check", () => {
  test("keeps each scan at once, tells nobody, and outlives a restart", async () => {
    const { h, room } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    let told = 0;
    const unsubscribe = subscribe(() => told++);
    const first = recordScan(h.db, h.actor, room, isbn.emma);
    expect(first).toMatchObject({ found: 1, total: 2 });
    expect(first?.answer?.kind).toBe("here");
    recordScan(h.db, h.actor, room, isbn.faust);
    recordScan(h.db, h.actor, room, isbn.unknown);
    unsubscribe();
    expect(told).toBe(0);

    prepareLocalDb(h.db);
    expect(rowsOf(h, room)).toEqual({
      Emma: "here",
      Faust: "elsewhere",
      [isbn.unknown]: "unknown",
      Momo: "missing",
      "The Hobbit": "lent",
    });
    expect(listChecks(h.db)).toEqual([
      {
        locationId: room,
        name: "Living room",
        inside: true,
        found: 1,
        total: 2,
      },
    ]);
  });

  test("shows the covers as the Library does", async () => {
    const { h, room, emma } = await withShelf();
    await addCover(h.admin.api, emma.id, "green");
    await pullInto(h.db, h.admin.api);
    startCheck(h.db, { locationId: room, inside: true }, 1);
    const row = getCheck(h.db, room)?.rows.find((r) => r.book?.id === emma.id);
    expect(toneOf(row?.book?.thumbnailUrl ?? null)).not.toBeNull();
    expect(row?.book?.thumbnailUrl).toBe(getBook(h.db, emma.id)?.thumbnailUrl);
  });

  test("is one per place, and starting it again keeps its scans", async () => {
    const { h, room, study } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 2);
    startCheck(h.db, { locationId: study, inside: true }, 1);
    recordScan(h.db, h.actor, room, isbn.emma);
    startCheck(h.db, { locationId: room, inside: false }, 3);
    expect(listChecks(h.db)).toMatchObject([
      { name: "Study" },
      { name: "Living room", found: 1, total: 2 },
    ]);
  });

  test("ends when it is finished or the copy is emptied", async () => {
    const { h, room, study } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    startCheck(h.db, { locationId: study, inside: true }, 2);
    finishCheck(h.db, room);
    expect(getCheck(h.db, room)).toBeNull();
    expect(listChecks(h.db)).toHaveLength(1);
    emptyLocalDb(h.db);
    prepareLocalDb(h.db);
    expect(listChecks(h.db)).toEqual([]);
  });

  test("is hidden when its place was deleted", async () => {
    const { h, study, room } = await withShelf();
    startCheck(h.db, { locationId: study, inside: true }, 1);
    await h.admin.api.locations[":id"].$delete({
      param: { id: study },
      query: { moveContentsTo: room },
    });
    await pullInto(h.db, h.admin.api);
    expect(getCheck(h.db, study)).toBeNull();
    expect(listChecks(h.db)).toEqual([]);
  });

  test("follows what others change meanwhile", async () => {
    const { h, room, study } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    await ok(
      h.member.api.books[":id"].copies[":copyId"].$patch({
        param: { id: h.books.momo, copyId: h.copies.momo },
        json: { locationId: study },
      }),
    );
    await pullInto(h.db, h.admin.api);
    expect(getCheck(h.db, room)).toMatchObject({ found: 0, total: 1 });
  });
});

describe("a row", () => {
  const row = (h: Household, locationId: string, title: string) => {
    const found = getCheck(h.db, locationId)?.rows.find(
      ({ book }) => book?.title === title,
    );
    if (!found) throw new Error(`No row for ${title}`);
    return found;
  };

  test("is ticked by hand and taken back", async () => {
    const { h, room } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    toggleRow(h.db, room, row(h, room, "Momo"));
    expect(rowsOf(h, room).Momo).toBe("here");
    toggleRow(h.db, room, row(h, room, "Momo"));
    expect(rowsOf(h, room).Momo).toBe("missing");

    recordScan(h.db, h.actor, room, isbn.emma);
    toggleRow(h.db, room, row(h, room, "Emma"));
    expect(rowsOf(h, room).Emma).toBe("missing");
  });

  test("of a borrowed book is taken back and ticked again", async () => {
    const { h, room } = await withShelf();
    await ok(
      h.admin.api.books.$post({
        json: {
          title: "Jane Eyre",
          authors: [],
          isbns: [isbn.eyre],
          borrowedFrom: { id: h.lena },
          borrowedOn: "2026-11-01",
        },
      }),
    );
    await pullInto(h.db, h.admin.api);
    startCheck(h.db, { locationId: room, inside: true }, 1);
    recordScan(h.db, h.actor, room, isbn.eyre);
    const eyre = row(h, room, "Jane Eyre");
    expect(eyre).toMatchObject({
      group: "here",
      book: { borrowedFrom: { contactName: "Lena" } },
    });
    toggleRow(h.db, room, eyre);
    expect(rowsOf(h, room)["Jane Eyre"]).toBeUndefined();
    toggleRow(h.db, room, eyre);
    expect(rowsOf(h, room)["Jane Eyre"]).toBe("here");
  });

  test("still missed is known with where it was recorded", async () => {
    const { h, room, emma } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    const missed = unscannedBooks(h.db, room);
    expect(missed.find(({ bookId }) => bookId === emma.id)).toEqual({
      bookId: emma.id,
      locationId: h.db.select().from(copy).where(eq(copy.id, emma.copyId)).get()
        ?.locationId,
    });
  });

  test("of an unknown ISBN becomes the book the person names", async () => {
    const { h, room, emma } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    recordScan(h.db, h.actor, room, isbn.emmaPaperback);
    takeAsSame(h.db, room, isbn.emmaPaperback, emma.id);
    expect(rowsOf(h, room)).toMatchObject({ Emma: "here" });
    const again = recordScan(h.db, h.actor, room, isbn.emmaPaperback);
    expect(again?.answer?.kind).toBe("again");
  });

  test("of an unknown book is settled once it is on the To add list", async () => {
    const { h, room } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    recordScan(h.db, h.actor, room, isbn.unknown);
    keepToAdd(h.db, {
      isbn13: isbn.unknown,
      destination: { kind: "library", locationId: room, format: null },
      scannedAt: 1,
    });
    expect(rowsOf(h, room)[isbn.unknown]).toBe("unknown, settled");
  });
});

describe("putting a difference right", () => {
  test("offline moves the copy, waits, and arrives", async () => {
    const { h, room, shelf, faust } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    recordScan(h.db, h.actor, room, isbn.faust);
    h.net.fault = () => "fail";
    moveFromCheck(h.db, h.actor, room, [faust.copyId], shelf);
    moveFromCheck(h.db, h.actor, room, [h.copies.momo], null);
    expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
    expect(waitingCount(h.db)).toBe(2);
    expect(rowsOf(h, room)).toMatchObject({
      Faust: "elsewhere, settled",
      Momo: "missing, settled",
    });
    expect(getCheck(h.db, room)).toMatchObject({ found: 0, total: 2 });

    await expectSynced(h);
    expect(placeOf(h, faust.copyId)).toBe(shelf);
    expect(placeOf(h, h.copies.momo)).toBeNull();
    expect(rowsOf(h, room)).toMatchObject({
      Faust: "elsewhere, settled",
      Momo: "missing, settled",
    });
  });

  test("is undone, also after it was sent and moved twice", async () => {
    const { h, room, shelf, study, faust } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    recordScan(h.db, h.actor, room, isbn.faust);
    moveFromCheck(h.db, h.actor, room, [faust.copyId], shelf);
    await expectSynced(h);
    moveFromCheck(h.db, h.actor, room, [faust.copyId], room);
    undoMoves(h.db, h.actor, room, [faust.copyId]);
    expect(rowsOf(h, room).Faust).toBe("elsewhere");
    await expectSynced(h);
    expect(placeOf(h, faust.copyId)).toBe(study);
  });

  test("is open again when the server refuses it", async () => {
    const { h, room, study, faust } = await withShelf();
    const box = await ok(
      h.admin.api.locations.$post({ json: { name: "Box", parentId: room } }),
    );
    await pullInto(h.db, h.admin.api);
    startCheck(h.db, { locationId: room, inside: true }, 1);
    recordScan(h.db, h.actor, room, isbn.faust);
    moveFromCheck(h.db, h.actor, room, [faust.copyId], box.id);
    await h.admin.api.locations[":id"].$delete({
      param: { id: box.id },
      query: {},
    });
    await expectSynced(h);
    expect(listRefused(h.db)).toHaveLength(1);
    expect(rowsOf(h, room).Faust).toBe("elsewhere");
    expect(placeOf(h, faust.copyId)).toBe(study);
  });

  test("with no location is taken back when the book turns up after all", async () => {
    const { h, room, shelf, emma } = await withShelf();
    startCheck(h.db, { locationId: room, inside: true }, 1);
    moveFromCheck(h.db, h.actor, room, [emma.copyId], null);
    expect(placeOf(h, emma.copyId)).toBeNull();
    const found = recordScan(h.db, h.actor, room, isbn.emma);
    expect(found).toMatchObject({ found: 1, answer: { kind: "here" } });
    expect(placeOf(h, emma.copyId)).toBe(shelf);
  });
});
