import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import {
  fetchMarks,
  latestHighlights,
  listMarks,
  listSharedHighlights,
  type Mark,
  noteChanged,
} from "./marks.ts";
import {
  LocalRefusal,
  noteMark,
  putMark,
  removeBooks,
  removeMark,
} from "./queue.ts";
import { listRefused, waitingCount } from "./queue-list.ts";
import { book, mark } from "./schema.ts";
import { sync } from "./sync.ts";
import { ok } from "./test/fixture.ts";
import { expectSynced, type Household, setup } from "./test/queue-setup.ts";

const locator = JSON.stringify({
  href: "one.xhtml",
  type: "application/xhtml+xml",
  locations: { progression: 0, totalProgression: 0.5 },
  text: { before: "", highlight: "The ferry left", after: "" },
});

const draft = (h: Household) => ({
  bookId: h.books.momo,
  format: "epub" as const,
  locator,
});

const serverMarks = async (h: Household) =>
  (
    await ok(
      h.admin.api.books[":bookId"].marks.$get({
        param: { bookId: h.books.momo },
        query: {},
      }),
    )
  ).items;

async function offline(h: Household) {
  h.net.fault = () => "fail";
  expect(await sync(h.db, h.server)).toEqual({ status: "offline" });
}

/** The server's answer as the phone's copy, and the same from both. */
async function expectSameMarks(h: Household) {
  await fetchMarks(h.db, h.server);
  expect(listMarks(h.db, h.books.momo)).toEqual(await serverMarks(h));
}

describe("bookmarks", () => {
  test("set, noted and removed offline, then sent", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    await offline(h);

    const first = putMark(h.db, h.actor, draft(h));
    const second = putMark(h.db, h.actor, draft(h));
    putMark(h.db, h.actor, { ...draft(h), id: first, note: " Here " });
    removeMark(h.db, h.actor, { id: second });
    expect(listMarks(h.db, h.books.momo)).toEqual([
      expect.objectContaining({ id: first, note: "Here" }),
    ]);
    expect(waitingCount(h.db)).toBe(4);

    await expectSynced(h);
    await expectSameMarks(h);
    expect(listMarks(h.db, h.books.momo)).toHaveLength(1);
  });

  test("undoing a removal brings it back under its id", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    const id = putMark(h.db, h.actor, draft(h));
    await expectSynced(h);
    await expectSameMarks(h);

    await offline(h);
    removeMark(h.db, h.actor, { id });
    putMark(h.db, h.actor, { ...draft(h), id });
    await expectSynced(h);
    await expectSameMarks(h);
    expect(listMarks(h.db, h.books.momo).map((m) => m.id)).toEqual([id]);
  });

  test("a change made elsewhere arrives, under what still waits", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    await fetchMarks(h.db, h.server);
    const id = crypto.randomUUID();
    await ok(h.admin.api.marks[":id"].$put({ param: { id }, json: draft(h) }));
    await offline(h);
    const own = putMark(h.db, h.actor, draft(h));

    h.net.fault = () => undefined;
    await fetchMarks(h.db, h.server);
    expect(
      listMarks(h.db, h.books.momo)
        .map((m) => m.id)
        .sort(),
    ).toEqual([id, own].sort());
  });

  test("a removed book keeps its place on the phone while it has a bookmark", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    putMark(h.db, h.actor, draft(h));
    removeBooks(h.db, h.actor, { bookIds: [h.books.momo] });
    await expectSynced(h);
  });

  test("a note the server would refuse is not queued", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    expect(() =>
      putMark(h.db, h.actor, { ...draft(h), note: "x".repeat(2001) }),
    ).toThrow(LocalRefusal);
  });

  test("a refused one is listed, and the next fetch takes it out", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    await fetchMarks(h.db, h.server);
    putMark(h.db, h.actor, { ...draft(h), locator: "nowhere" });
    await sync(h.db, h.server);
    expect(listRefused(h.db)).toEqual([
      expect.objectContaining({ kind: "markPut" }),
    ]);
    await expectSameMarks(h);
  });

  test("a server without bookmarks is not asked", async () => {
    const h = await setup();
    let asked = 0;
    const fetchWithout: typeof fetch = async (input, init) => {
      const res = await (h.server.fetch ?? fetch)(input, init);
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/marks")) asked += 1;
      if (!url.endsWith("/instance")) return res;
      const body = await res.json();
      delete body.capabilities.marks;
      return Response.json(body);
    };
    const server = { ...h.server, fetch: fetchWithout };
    await sync(h.db, server);
    await fetchMarks(h.db, server);
    expect(asked).toBe(0);
  });
});

const highlight = (h: Household) => ({
  ...draft(h),
  kind: "highlight" as const,
  colour: "yellow" as const,
});

const serverHighlights = async (h: Household) =>
  (
    await ok(
      h.admin.api.books[":bookId"].marks.$get({
        param: { bookId: h.books.momo },
        query: { highlights: "true" },
      }),
    )
  ).items;

/** The server as one from before highlights answers for itself. */
function withoutHighlights(h: Household) {
  const asked: string[] = [];
  const fetchWithout: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const res = await (h.server.fetch ?? fetch)(request.clone());
    asked.push(`${request.method} ${new URL(request.url).pathname}`);
    if (!request.url.endsWith("/instance")) return res;
    const body = await res.json();
    delete body.capabilities.highlights;
    return Response.json(body);
  };
  return { asked, server: { ...h.server, fetch: fetchWithout } };
}

describe("highlights", () => {
  test("a note typed on an entry keeps colour and sharing", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    const id = putMark(h.db, h.actor, {
      ...highlight(h),
      colour: "pink",
      shared: true,
    });
    const other = putMark(h.db, h.actor, highlight(h));
    removeMark(h.db, h.actor, { id: other });

    expect(noteMark(h.db, h.actor, id, " Here ")).toBe(true);
    expect(noteMark(h.db, h.actor, other, "Lost")).toBe(false);

    expect(listMarks(h.db, h.books.momo)).toMatchObject([
      { id, note: "Here", colour: "pink", shared: true },
    ]);
    await expectSynced(h);
    await fetchMarks(h.db, h.server);
    expect(listMarks(h.db, h.books.momo)).toMatchObject([
      { id, note: "Here", colour: "pink", shared: true },
    ]);
  });

  test("made, shared and removed offline, then sent", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    await offline(h);

    const kept = putMark(h.db, h.actor, highlight(h));
    const gone = putMark(h.db, h.actor, highlight(h));
    putMark(h.db, h.actor, {
      ...highlight(h),
      id: kept,
      colour: "pink",
      shared: true,
    });
    removeMark(h.db, h.actor, { id: gone });
    expect(listMarks(h.db, h.books.momo)).toMatchObject([
      { id: kept, kind: "highlight", colour: "pink", shared: true },
    ]);

    await expectSynced(h);
    await fetchMarks(h.db, h.server);
    expect(listMarks(h.db, h.books.momo)).toEqual(await serverHighlights(h));
    expect(listMarks(h.db, h.books.momo)).toMatchObject([{ shared: true }]);
  });

  test("shared by someone else are copied, and go when taken back", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    const id = crypto.randomUUID();
    const put = (shared: boolean) =>
      ok(
        h.member.api.marks[":id"].$put({
          param: { id },
          json: { ...highlight(h), shared },
        }),
      );

    await put(true);
    await fetchMarks(h.db, h.server);
    expect(listSharedHighlights(h.db, h.books.momo)).toMatchObject([
      { id, userName: "Ben", passage: "The ferry left", note: null },
    ]);
    expect(listMarks(h.db, h.books.momo)).toEqual([]);

    await put(false);
    await fetchMarks(h.db, h.server);
    expect(listSharedHighlights(h.db, h.books.momo)).toEqual([]);
  });

  test("the latest of all books, without bookmarks and books that are gone", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    const { momo, hobbit, letters } = h.books;
    const at = (
      bookId: string,
      createdAt: number,
      kind: Mark["kind"] = "highlight",
    ) =>
      h.db
        .insert(mark)
        .values({
          id: `${kind} ${createdAt}`,
          bookId,
          format: "epub",
          locator,
          kind,
          shared: false,
          found: true,
          createdAt,
          updatedAt: createdAt,
        })
        .run();
    at(momo, 1);
    at(hobbit, 2);
    at(momo, 3);
    at(hobbit, 4, "bookmark");
    at(letters, 5);
    h.db.delete(book).where(eq(book.id, letters)).run();

    expect(latestHighlights(h.db, 2)).toEqual([
      {
        mark: expect.objectContaining({ id: "highlight 3", bookId: momo }),
        book: {
          id: momo,
          title: "Momo",
          authors: [],
          thumbnailUrl: null,
        },
      },
      {
        mark: expect.objectContaining({ id: "highlight 2", bookId: hobbit }),
        book: expect.objectContaining({ id: hobbit }),
      },
    ]);
    expect(latestHighlights(h.db, 20)).toHaveLength(3);
  });

  test("wait for a server that knows them, which is asked for none", async () => {
    const h = await setup();
    await sync(h.db, h.server);
    const old = withoutHighlights(h);
    await offline(h);
    const id = putMark(h.db, h.actor, highlight(h));
    removeMark(h.db, h.actor, { id });
    putMark(h.db, h.actor, { ...highlight(h), id });
    putMark(h.db, h.actor, draft(h));
    h.net.fault = () => undefined;

    await sync(h.db, old.server);
    await fetchMarks(h.db, old.server);
    expect(old.asked.filter((a) => a.includes("/marks/"))).toHaveLength(1);
    expect(old.asked.some((a) => a.endsWith("/marks/shared"))).toBe(false);
    expect(waitingCount(h.db)).toBe(3);
  });
});

describe("a note typed into the player", () => {
  test.each([
    ["is new", null, "", "Here.", true],
    ["is emptied", "Here.", "Here.", " ", true],
    ["stays as it was", "Here.", "Here.", " Here. ", false],
    ["was never written", null, "", "", false],
    ["was left alone over a newer one", "Newer.", "Old.", "Old.", false],
    ["was left alone over one since removed", null, "Old.", "Old.", false],
  ])("counts as a change when it %s", (_, note, opened, typed, changed) => {
    expect(noteChanged({ note }, opened, typed)).toBe(changed);
  });
});
