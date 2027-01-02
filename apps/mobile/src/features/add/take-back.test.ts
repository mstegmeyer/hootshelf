import { describe, expect, test, vi } from "vitest";
import { getBook } from "../../data/library.ts";
import { forgetReading, removeBooks } from "../../data/queue.ts";
import { sync } from "../../data/sync.ts";
import { ok, pullInto } from "../../data/test/fixture.ts";
import { type Household, setup } from "../../data/test/queue-setup.ts";
import { type Added, canTakeBack, settle, takeBack } from "./take-back.ts";

const nothing: Omit<Added, "bookId"> = {
  title: "Emma",
  newBook: false,
  copyIds: [],
  files: [],
};

function serverOf(h: Household) {
  return {
    refresh: () => sync(h.db, h.server),
    remove: vi.fn((input: Parameters<typeof removeBooks>[2]) =>
      removeBooks(h.db, h.actor, input),
    ),
    deleteLoan: (id: string) =>
      ok(h.admin.api.loans[":id"].$delete({ param: { id } })),
    async clearReading(
      bookId: string,
      seen: { id: string; status: "want" | "reading" },
    ) {
      await ok(
        h.admin.api.reading.books[":bookId"].$delete({
          param: { bookId },
          query: { readingId: seen.id, status: seen.status },
        }),
      );
      forgetReading(h.db, h.admin.id, bookId, seen);
    },
  };
}

type Extra = { copy?: object; wantToRead?: boolean; borrowedFrom?: object };

/** A book as the card makes it, and what it keeps to take it back. */
async function newBook(h: Household, extra: Extra, reading?: "want") {
  const book = await ok(
    h.admin.api.books.$post({
      json: {
        title: "Emma",
        authors: [],
        ...extra,
        ...(extra.borrowedFrom && { borrowedOn: "2026-11-20" }),
      },
    }),
  );
  await pullInto(h.db, h.admin.api);
  const added = settle(h.db, h.admin.id, {
    ...nothing,
    bookId: book.id,
    newBook: true,
    copyIds: book.copies.map((copy) => copy.id),
    ...(extra.borrowedFrom && { borrowed: true }),
    ...(reading && { reading: { status: reading } }),
  });
  return added;
}

/** What the server has of a book. */
const onServer = async (h: Household, id: string) => {
  const res = await h.admin.api.books[":id"].$get({ param: { id } });
  return res.status === 200 ? await res.json() : null;
};

const take = (h: Household, added: Added, server = serverOf(h)) =>
  takeBack(h.db, h.admin.id, added, server);

const copyIdsOf = (h: Household, bookId: string) =>
  getBook(h.db, bookId, h.admin.id)?.copies.map((copy) => copy.id) ?? [];

describe("taking back a book just added", () => {
  test("a new book goes whole", async () => {
    const h = await setup();
    const added = await newBook(h, { copy: {} });
    expect(await take(h, added)).toBe("gone");
    await sync(h.db, h.server);
    expect(await onServer(h, added.bookId)).toBeNull();
  });

  test("a copy added to a book goes alone", async () => {
    const h = await setup();
    const before = copyIdsOf(h, h.books.dune);
    const book = await ok(
      h.admin.api.books[":id"].copies.$post({
        param: { id: h.books.dune },
        json: {},
      }),
    );
    await pullInto(h.db, h.admin.api);
    const copyIds = book.copies
      .map((copy) => copy.id)
      .filter((id) => !before.includes(id));
    const added = { ...nothing, bookId: h.books.dune, copyIds };
    expect(await take(h, added)).toBe("gone");
    await sync(h.db, h.server);
    const left = await onServer(h, h.books.dune);
    expect(left && "copies" in left && left.copies.map((c) => c.id)).toEqual(
      before,
    );
  });

  test("a copy lent meanwhile stays", async () => {
    const h = await setup();
    const added = await newBook(h, { copy: {} });
    await ok(
      h.admin.api.loans.lent.$post({
        json: {
          copyId: added.copyIds[0] ?? "",
          contact: { name: "Mia" },
          startedOn: "2026-11-20",
        },
      }),
    );
    expect(await take(h, added)).toBe("kept");
    await sync(h.db, h.server);
    expect(copyIdsOf(h, added.bookId)).toEqual(added.copyIds);
  });

  test("a book somebody started to read loses the copy and stays", async () => {
    const h = await setup();
    const added = await newBook(h, { copy: {} });
    await ok(
      h.member.api.reading.books[":bookId"].$put({
        param: { bookId: added.bookId },
        json: { status: "reading", date: "2026-11-20" },
      }),
    );
    expect(await take(h, added)).toBe("kept");
    await sync(h.db, h.server);
    expect(await onServer(h, added.bookId)).toMatchObject({ copies: [] });
  });

  test("a new wish goes with its book", async () => {
    const h = await setup();
    const added = await newBook(h, { wantToRead: true }, "want");
    expect(await take(h, added)).toBe("gone");
    await sync(h.db, h.server);
    expect(await onServer(h, added.bookId)).toBeNull();
  });

  test("a wish somebody started to read meanwhile stays", async () => {
    const h = await setup();
    const added = await newBook(h, { wantToRead: true }, "want");
    await ok(
      h.admin.api.reading.books[":bookId"].$put({
        param: { bookId: added.bookId },
        json: { status: "reading", date: "2026-11-20" },
      }),
    );
    const server = serverOf(h);
    expect(await take(h, added, server)).toBe("kept");
    expect(await onServer(h, added.bookId)).not.toBeNull();
    expect(server.remove).not.toHaveBeenCalled();
  });

  test("a new borrowed book goes with its loan", async () => {
    const h = await setup();
    const added = await newBook(h, { borrowedFrom: { name: "Mia" } });
    expect(added.loanId).toBeDefined();
    expect(await take(h, added)).toBe("gone");
    await sync(h.db, h.server);
    expect(await onServer(h, added.bookId)).toBeNull();
  });

  test("taken back twice, the second time does nothing", async () => {
    const h = await setup();
    const added = await newBook(h, { copy: {} });
    await take(h, added);
    const server = serverOf(h);
    expect(await take(h, added, server)).toBe("gone");
    expect(server.remove).not.toHaveBeenCalled();
  });

  test("nothing made is nothing to take back", () => {
    expect(canTakeBack({ ...nothing, bookId: "x" })).toBe(false);
    expect(canTakeBack({ ...nothing, bookId: "x", copyIds: ["y"] })).toBe(true);
  });
});
