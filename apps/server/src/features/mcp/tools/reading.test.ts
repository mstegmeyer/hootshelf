import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../../test/app.ts";
import { connectMcp } from "../../../test/mcp.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const send = async (path: string, body?: unknown, method = "POST") => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    expect(res.ok).toBe(true);
    // biome-ignore lint/suspicious/noExplicitAny: each route answers its own shape
    return (await res.json()) as any;
  };
  const { secret } = await send("/account/api-keys", {
    name: "Agent",
    access: "write",
  });
  const { call, client } = await connectMcp(app.app, secret);
  const add = async (input: object = {}): Promise<string> =>
    (
      await send("/books", {
        title: "Emma",
        pageCount: 412,
        duration: 12_300_500,
        copy: {},
        ...input,
      })
    ).id;
  const state = (id: string) => send(`/reading/books/${id}`, undefined, "GET");
  const set = (bookId: string, status: string, rest: object = {}) =>
    call("set_reading_status", {
      bookId,
      status,
      day: "2020-03-01",
      ...rest,
    });
  const log = (bookId: string, rest: object) =>
    call("log_progress", { bookId, day: "2020-02-02", ...rest });
  /** Makes the database refuse one kind of write, so a second change fails. */
  const breakOn = (event: string) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    app.db.run(
      sql.raw(
        `create trigger broken before ${event} begin select raise(abort, 'broken'); end`,
      ),
    );
  };
  return { app, token, call, client, send, add, state, set, log, breakOn };
}

describe("log_progress", () => {
  it("logs a page and a time", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    expect((await log(id, { page: 100 })).data).toEqual({
      done: true,
      reading: { status: "reading", startedOn: "2020-01-02", page: 100 },
      notes: [],
    });
    const { data } = await log(id, { day: "2020-02-03", time: "1:02" });
    expect(data.reading.time).toBe("1:02:00");
    expect((await state(id)).current.entries).toHaveLength(2);
  });

  it("saves a page count on a book without one", async () => {
    const { add, set, log, send } = await setup();
    const id = await add({ pageCount: undefined });
    await set(id, "reading");
    await log(id, { page: 10, pageCount: 300 });
    expect((await send(`/books/${id}`, undefined, "GET")).pageCount).toBe(300);
  });

  it("refuses progress on a book not being read", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "want");
    const { isError, data } = await log(id, { page: 1 });
    expect([isError, data.error.code]).toEqual([true, "not_reading"]);
    expect((await state(id)).current).toMatchObject({
      status: "want",
      entries: [],
    });
  });

  it("takes one of page and time, and only a real time", async () => {
    const { add, set, log } = await setup();
    const id = await add();
    await set(id, "reading");
    for (const args of [{}, { page: 1, time: "0:01" }, { time: "90 min" }]) {
      const { data } = await log(id, args);
      expect(data.error.code).toBe("validation_failed");
    }
    expect((await log(id, { time: "90" })).data.error.message).toContain(
      "h:mm",
    );
  });

  it("corrects 312 to 212 on the same day", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { page: 312 });
    const { data } = await log(id, { page: 212, correct: true });
    expect(data.notes).toEqual([
      "The entry of 2020-02-02 (page 312) was replaced.",
    ]);
    const { entries } = (await state(id)).current;
    expect(entries).toEqual([
      expect.objectContaining({ date: "2020-02-02", page: 212 }),
    ]);
  });

  it("keeps the old entry when the correction is refused", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading");
    await log(id, { page: 312 });
    const { data } = await log(id, { page: 500, correct: true });
    expect(data.error.code).toBe("beyond_last_page");
    expect((await state(id)).current.entries).toEqual([
      expect.objectContaining({ page: 312 }),
    ]);
  });

  it("refuses to correct where nothing is logged", async () => {
    const { add, set, log } = await setup();
    const id = await add();
    for (const status of [undefined, "reading"]) {
      if (status) await set(id, status);
      const { data } = await log(id, { page: 1, correct: true });
      expect(data.error.code).toBe("nothing_to_correct");
    }
  });

  // Sent again, a correction whose entry is not the latest would delete another.
  it.each([
    {
      name: "a later day",
      other: { day: "2020-02-05", page: 100 },
      named: "2020-02-05 (page 100)",
    },
    {
      name: "further into the book on the same day",
      other: { day: "2020-02-02", page: 100 },
      named: "2020-02-02 (page 100)",
    },
    {
      name: "further into the book by time on the same day",
      other: { day: "2020-02-02", time: "1:00" },
      named: "2020-02-02 (time 1:00:00)",
    },
  ])("refuses a correction behind $name", async ({ other, named }) => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, other);
    await log(id, { day: other.day, page: 312 });
    const before = await state(id);
    const { data } = await log(id, { page: 50, correct: true });
    expect(data.error.code).toBe("later_entry");
    expect(data.error.message).toContain(named);
    expect(data.error.message).toContain("in the app");
    expect(await state(id)).toEqual(before);
  });

  it("leaves the same entries when a correction is sent twice", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { day: "2020-02-01", page: 300 });
    await log(id, { page: 100 });
    await log(id, { page: 312 });
    const entries = async () =>
      (await state(id)).current.entries.map(
        (e: { date: string; page: number }) => [e.date, e.page],
      );
    await log(id, { page: 212, correct: true });
    const once = await entries();
    expect(once).toEqual([
      ["2020-02-02", 212],
      ["2020-02-02", 100],
      ["2020-02-01", 300],
    ]);
    await log(id, { page: 212, correct: true });
    expect(await entries()).toEqual(once);
  });

  it("refuses the last page again on a finished book", async () => {
    const { add, set, log, state, send } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { page: 412 });
    const inApp = await add({ title: "In the app" });
    await send(`/reading/books/${inApp}/finish`, { date: null });
    for (const [book, day] of [
      [id, "finished on 2020-02-02"],
      [inApp, "no finish day"],
    ] as const) {
      const before = await state(book);
      const { data } = await log(book, { page: 412 });
      expect(data.error.code).toBe("already_finished");
      expect(data.error.message).toContain(day);
      expect(data.error.message).toContain("again");
      expect(await state(book)).toEqual(before);
    }
  });

  it("names the entry that still counts after an older one is logged", async () => {
    const { add, set, log, client } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { day: "2020-02-05", page: 200 });
    const { data } = await log(id, { page: 12 });
    expect(data.notes).toEqual([
      "The latest entry is still 2020-02-05 (page 200), and correct: true would replace that one.",
    ]);
    const tool = (await client.listTools()).tools.find(
      (t) => t.name === "log_progress",
    );
    const fields = tool?.inputSchema.properties as Record<
      string,
      { description: string }
    >;
    for (const text of [tool?.description, fields.correct?.description]) {
      expect(text).toContain("the last day");
      expect(text).toContain("furthest");
    }
    expect(tool?.description).toContain("end of an audiobook does not");
  });

  it("logs the same entry only once, so it can still be corrected", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading");
    await log(id, { page: 312 });
    const again = await log(id, { page: 312 });
    expect(again.data).toMatchObject({
      done: true,
      notes: ["That entry is already logged, so it was not logged again."],
    });
    await log(id, { time: "1:00" });
    await log(id, { time: "1:00" });
    expect((await state(id)).current.entries).toHaveLength(2);
    await log(id, { page: 212, correct: true });
    expect((await log(id, { page: 212, correct: true })).data.notes).toEqual([
      "That entry is already logged, so it was not logged again.",
    ]);
    expect((await state(id)).current.entries).toHaveLength(2);
  });

  it("logs an entry sent twice at the same time once", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading");
    const answers = await Promise.all([
      log(id, { page: 100 }),
      log(id, { page: 100 }),
    ]);
    expect(answers.map(({ data }) => data.done)).toEqual([true, true]);
    expect((await state(id)).current.entries).toHaveLength(1);
  });

  it("only deletes when the corrected entry is logged already", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading");
    await log(id, { page: 212 });
    await log(id, { page: 312 });
    const { data } = await log(id, { page: 212, correct: true });
    expect(data.notes).toEqual([
      "The entry of 2020-02-02 (page 312) was replaced.",
    ]);
    expect((await state(id)).current.entries).toEqual([
      expect.objectContaining({ page: 212 }),
    ]);
  });

  // The phone's reader logs the last page without finishing the book.
  it.each([false, true])(
    "finishes a book whose last page the reader logged (correct: %s)",
    async (correct) => {
      const { add, set, log, state, send } = await setup();
      const id = await add();
      await set(id, "reading", { day: "2020-01-02" });
      await send(`/reading/books/${id}/progress`, {
        date: "2020-02-02",
        page: 412,
        automatic: true,
      });
      expect((await state(id)).current.status).toBe("reading");
      const { data } = await log(id, { page: 412, correct });
      expect(data.reading).toMatchObject({
        status: "read",
        endedOn: "2020-02-02",
      });
      expect(data.notes).toEqual([
        "That was the last page, so the book is now marked as read, finished on 2020-02-02.",
      ]);
      expect((await state(id)).current.status).toBe("read");
    },
  );

  it("keeps a book finished when the corrected entry was at the end of the audio", async () => {
    const { add, set, log } = await setup();
    const id = await add({ duration: 12_300_000 });
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { time: "3:25" });
    const { data } = await log(id, { page: 412, correct: true });
    expect(data.reading.status).toBe("read");
  });

  // A count that is not stored must not decide which entry is the latest.
  it("deletes at most one entry when a correction with an unsaved page count is sent twice", async () => {
    const { add, set, log, state } = await setup();
    const id = await add({ pageCount: undefined });
    await set(id, "reading");
    for (const entry of [{ time: "1:10" }, { time: "1:00" }, { page: 212 }]) {
      await log(id, entry);
    }
    const correction = { page: 212, pageCount: 400, correct: true };
    await log(id, correction);
    await log(id, correction);
    expect((await state(id)).current.entries.length).toBeGreaterThanOrEqual(2);
  });

  it.each([false, true])(
    "says that a page count was not saved with a logged entry (correct: %s)",
    async (correct) => {
      const { add, set, log, send } = await setup();
      const id = await add({ pageCount: undefined });
      await set(id, "reading");
      await log(id, { page: 312 });
      const { data } = await log(id, { page: 312, pageCount: 400, correct });
      expect(data.notes).toContain(
        "The page count was not saved; it can go with the next entry.",
      );
      expect(
        (await send(`/books/${id}`, undefined, "GET")).pageCount,
      ).toBeNull();
      const next = await log(id, { page: 320, pageCount: 400 });
      expect(next.data.notes).toEqual([]);
    },
  );

  it("says that the last page finished the book", async () => {
    const { add, set, log } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    const { data } = await log(id, { page: 412 });
    expect(data.reading).toMatchObject({
      status: "read",
      endedOn: "2020-02-02",
    });
    expect(data.notes).toEqual([
      "That was the last page, so the book is now marked as read, finished on 2020-02-02.",
    ]);
  });

  it("finishes the book when the corrected entry is the last page", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { page: 41 });
    const { data } = await log(id, { page: 412, correct: true });
    expect(data.reading.status).toBe("read");
    expect(data.notes).toContain(
      "That was the last page, so the book is now marked as read, finished on 2020-02-02.",
    );
    expect((await state(id)).current.entries).toEqual([
      expect.objectContaining({ page: 412 }),
    ]);
  });

  it("corrects a last page logged by mistake", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { page: 412 });
    const { data } = await log(id, { page: 212, correct: true });
    expect(data.reading).toEqual({
      status: "reading",
      startedOn: "2020-01-02",
      page: 212,
      format: "print",
    });
    expect(data.notes).toContain(
      "The book is being read again, no longer finished on 2020-02-02.",
    );
    expect((await state(id)).current.entries).toHaveLength(1);
  });

  // Replacing the final entry by the same would reopen the book.
  it("does not take the end of a finished book as a correction", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "read", { rating: 5 });
    const before = await state(id);
    for (const entry of [{ page: 412 }, { time: "3:25:00" }]) {
      const { data } = await log(id, {
        ...entry,
        correct: true,
        confirmLoss: true,
      });
      expect(data.error.code).toBe("already_finished");
      expect(data.error.message).toContain("set_reading_status");
    }
    expect(await state(id)).toEqual(before);
  });

  it("asks before a correction that reopens a reviewed book", async () => {
    const { add, set, log, state } = await setup();
    const id = await add();
    await set(id, "read", { rating: 4, note: "Good" });
    const before = await state(id);
    const asked = await log(id, { page: 212, correct: true });
    expect(asked.data).toMatchObject({ done: false, reason: "would_lose" });
    expect(asked.data.message).toContain(
      "your rating (4), your note and the finish day (2020-03-01)",
    );
    expect(asked.data.message).toContain("confirmLoss: true");
    expect(asked.data.lost).toEqual({
      rating: 4,
      note: "Good",
      finishedOn: "2020-03-01",
    });
    expect(await state(id)).toEqual(before);
    const { data } = await log(id, {
      page: 212,
      correct: true,
      confirmLoss: true,
    });
    expect(data.reading).toEqual({
      status: "reading",
      page: 212,
      format: "print",
    });
    expect(data.notes).toContain(
      'Removed: your rating (4), your note ("Good") and the finish day (2020-03-01).',
    );
  });

  it("does not ask when a correction keeps the book finished", async () => {
    const { add, set, log, send } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { page: 312 });
    await send(`/reading/books/${id}/finish`, { date: null });
    await send(`/reading/books/${id}/review`, { rating: 4 }, "PUT");
    const { data } = await log(id, { page: 212, correct: true });
    expect(data.reading).toMatchObject({
      status: "read",
      rating: 4,
      page: 212,
    });
  });

  it("says that the new entry stays when the old one cannot be deleted", async () => {
    const { add, set, log, state, breakOn } = await setup();
    const id = await add();
    await set(id, "reading");
    await log(id, { page: 312 });
    breakOn("delete on reading_progress");
    const { isError, data } = await log(id, { page: 212, correct: true });
    expect(isError).toBe(true);
    expect(data.error.message).toContain(
      "The new entry was logged, but the old one (2020-02-02, page 312) was not deleted",
    );
    expect((await state(id)).current.entries).toHaveLength(2);
  });
});

describe("set_reading_status", () => {
  it("marks as read without a known day, with rating and note", async () => {
    const { add, set } = await setup();
    const id = await add();
    const { data } = await set(id, "read", {
      day: "unknown",
      rating: 4,
      note: "Good",
    });
    expect(data).toEqual({
      done: true,
      reading: { status: "read", rating: 4, note: "Good", format: "print" },
      notes: [],
    });
  });

  it("abandons with a rating", async () => {
    const { add, set } = await setup();
    const id = await add();
    await set(id, "reading", { day: "2020-01-02" });
    const { data } = await set(id, "abandoned", { rating: 1 });
    expect(data.reading).toEqual({
      status: "abandoned",
      startedOn: "2020-01-02",
      endedOn: "2020-03-01",
      rating: 1,
    });
    const again = await set(id, "abandoned", { day: "2020-04-01" });
    expect(again.data.reading.endedOn).toBe("2020-03-01");
    expect(again.data.notes).toEqual([
      "It was already abandoned on 2020-03-01; that day is unchanged.",
    ]);
  });

  it("wants an abandoned book again without asking, its review kept", async () => {
    const { add, set } = await setup();
    const id = await add();
    await set(id, "abandoned", { rating: 2, note: "Slow" });
    const { data } = await set(id, "want");
    expect(data).toMatchObject({
      done: true,
      reading: {
        status: "want",
        earlier: [{ status: "abandoned", rating: 2, note: "Slow" }],
      },
      notes: ["A new read-through began; the earlier one stays."],
    });
  });

  it("names the rating that a new one replaces", async () => {
    const { add, set } = await setup();
    const id = await add();
    expect((await set(id, "read", { rating: 4 })).data.notes).toEqual([]);
    expect((await set(id, "read", { rating: 4 })).data.notes).toEqual([]);
    const { data } = await set(id, "read", { rating: 2 });
    expect(data.reading.rating).toBe(2);
    expect(data.notes).toEqual(["The rating was 4 before."]);
  });

  it("starts a second read-through and says so", async () => {
    const { add, set } = await setup();
    const id = await add();
    await set(id, "read", { rating: 4 });
    const { data } = await set(id, "reading", { day: "2020-04-01" });
    expect(data.reading).toEqual({
      status: "reading",
      startedOn: "2020-04-01",
      earlier: [
        { status: "read", endedOn: "2020-03-01", rating: 4, format: "print" },
      ],
    });
    expect(data.notes).toEqual([
      "A new read-through began; the earlier one stays.",
    ]);
  });

  it("says how each finished read was read, where that is known", async () => {
    const { add, set } = await setup();
    const owned = await add();
    expect((await set(owned, "read")).data.reading.format).toBe("print");
    const { data } = await set(owned, "reading", { day: "2020-04-01" });
    expect(data.reading).not.toHaveProperty("format");
    expect(data.reading.earlier[0].format).toBe("print");
    const elsewhere = await add({
      title: "Elsewhere",
      copy: undefined,
      wantToRead: true,
    });
    expect((await set(elsewhere, "read")).data.reading).not.toHaveProperty(
      "format",
    );
  });

  it("refuses to abandon a finished book", async () => {
    const { add, set } = await setup();
    const id = await add();
    await set(id, "read", { note: "Good" });
    const { data } = await set(id, "abandoned", { note: "Bad" });
    expect(data.error.code).toBe("already_finished");
  });

  it("takes no unknown day for reading, and a review only for an end", async () => {
    const { add, set, state } = await setup();
    const id = await add();
    for (const [status, rest] of [
      ["reading", { day: "unknown" }],
      ["abandoned", { day: "unknown" }],
      ["want", { rating: 3 }],
      ["reading", { note: "Good" }],
      ["read", { undoFinish: true }],
      ["read", { note: "x".repeat(2001) }],
      ["read", { rating: 6 }],
    ] as const) {
      const { data } = await set(id, status, rest);
      expect(data.error.code, status).toBe("validation_failed");
    }
    expect((await state(id)).current).toBeNull();
  });

  const reviewed = { rating: 2, note: "Slow" };
  const read = [["read", reviewed]] as const;
  const abandoned = [["abandoned", reviewed]] as const;

  // Each would lose what the person cannot get back.
  it.each([
    {
      name: "an abandoned book is read again",
      before: abandoned,
      change: ["reading", {}],
      named:
        "your rating (2), your note and the day it was given up (2020-03-01)",
      removed:
        'your rating (2), your note ("Slow") and the day it was given up (2020-03-01)',
      after: { status: "reading", rating: undefined },
    },
    {
      name: "a finish is undone to reading",
      before: read,
      change: ["reading", { undoFinish: true }],
      named:
        "the finish day (2020-03-01) and the entry at the end of the book (page 412)",
      removed:
        "the finish day (2020-03-01) and the entry at the end of the book (page 412)",
      after: { status: "reading", rating: undefined, endedOn: undefined },
    },
    {
      name: "a finish is undone to want",
      before: read,
      change: ["want", { undoFinish: true }],
      named:
        "your rating (2), your note, the finish day (2020-03-01) and the entry at the end of the book (page 412)",
      removed:
        'your rating (2), your note ("Slow"), the finish day (2020-03-01) and the entry at the end of the book (page 412)',
      after: { status: "want", rating: undefined, endedOn: undefined },
    },
    {
      name: "a finish with only a day is undone",
      before: [["read", {}]],
      change: ["want", { undoFinish: true }],
      named:
        "the finish day (2020-03-01) and the entry at the end of the book (page 412)",
      removed:
        "the finish day (2020-03-01) and the entry at the end of the book (page 412)",
      after: { status: "want", endedOn: undefined },
    },
    {
      name: "a finished book gets another day",
      before: read,
      change: ["read", { day: "2020-04-01" }],
      named: "the finish day (2020-03-01)",
      removed: "the finish day (2020-03-01)",
      after: { status: "read", rating: 2, endedOn: "2020-04-01" },
    },
    {
      name: "a finished book loses its day",
      before: read,
      change: ["read", { day: "unknown" }],
      named:
        "the finish day (2020-03-01) and the entry at the end of the book (page 412)",
      removed:
        "the finish day (2020-03-01) and the entry at the end of the book (page 412)",
      after: { status: "read", rating: 2, endedOn: undefined },
    },
    {
      name: "a note replaces another",
      before: read,
      change: ["read", { note: "Better" }],
      named: "your note",
      removed: 'your note ("Slow")',
      after: { status: "read", note: "Better" },
    },
    {
      name: "a blank note clears one",
      before: abandoned,
      change: ["abandoned", { note: " " }],
      named: "your note",
      removed: 'your note ("Slow")',
      after: { status: "abandoned", note: undefined },
    },
    {
      name: "finishing an abandoned book replaces its note",
      before: abandoned,
      change: ["read", { note: "Better" }],
      named: "your note",
      removed: 'your note ("Slow")',
      after: { status: "read", rating: 2, note: "Better" },
    },
  ] as const)("asks when $name", async (row) => {
    const { before, change, named, removed, after } = row;
    const { add, set, state } = await setup();
    const id = await add();
    for (const [status, rest] of before) await set(id, status, rest);
    const kept = await state(id);
    const [status, rest] = change;

    const asked = await set(id, status, rest);
    expect(asked.data).toMatchObject({ done: false, reason: "would_lose" });
    expect(asked.data.message).toContain(`${named}.`);
    expect(asked.data.message).toContain("confirmLoss: true");
    expect(await state(id)).toEqual(kept);

    const { data } = await set(id, status, { ...rest, confirmLoss: true });
    expect(data.done).toBe(true);
    expect(data.notes).toContain(`Removed: ${removed}.`);
    for (const [key, value] of Object.entries(after)) {
      expect(data.reading[key], key).toEqual(value);
    }
  });

  it("does not ask when nothing would be lost", async () => {
    const { add, set, send } = await setup();
    const id = await add();
    await set(id, "read", { day: "unknown", note: "Good" });
    expect((await set(id, "read", { note: " Good " })).data.done).toBe(true);
    await send(`/reading/books/${id}/review`, { note: null }, "PUT");
    const { data } = await set(id, "read", { note: "New", day: "2020-03-01" });
    expect(data.reading).toMatchObject({ note: "New", endedOn: "2020-03-01" });
  });

  it("refuses to undo a finish that is not there, without asking first", async () => {
    const { add, set } = await setup();
    const id = await add();
    await set(id, "abandoned", { note: "Slow" });
    const { data } = await set(id, "want", { undoFinish: true });
    expect(data.error.code).toBe("not_finished");
  });

  it("removes what is there now, also when it changed after the question", async () => {
    const { add, set, send } = await setup();
    const id = await add();
    await set(id, "abandoned", { rating: 2 });
    await set(id, "reading");
    await send(`/reading/books/${id}/review`, { note: "Written since" }, "PUT");
    const { data } = await set(id, "reading", { confirmLoss: true });
    expect(data.notes).toContain(
      'Removed: your rating (2), your note ("Written since") and the day it was given up (2020-03-01).',
    );
  });

  it.each(["reading", "read"])(
    "names the day it was given up when it goes on to %s",
    async (status) => {
      const { add, set } = await setup();
      const id = await add();
      await set(id, "abandoned");
      const { data } = await set(id, status, { day: "2020-04-01" });
      expect(data.done).toBe(true);
      expect(data.notes).toContain("It was given up on 2020-03-01 before.");
    },
  );

  it("names the review from before a finish was undone when a new one replaces it", async () => {
    const { add, set } = await setup();
    const id = await add();
    const undo = () =>
      set(id, "reading", { undoFinish: true, confirmLoss: true });
    await set(id, "read", { rating: 2, note: "Slow" });
    expect((await undo()).data.reading.rating).toBeUndefined();
    const again = await set(id, "read");
    expect(again.data.reading).toMatchObject({ rating: 2, note: "Slow" });
    expect(again.data.notes).toEqual([]);

    await undo();
    const { data } = await set(id, "read", { rating: 4, note: "Better" });
    expect(data.reading).toMatchObject({ rating: 4, note: "Better" });
    expect(data.notes).toEqual([
      'Removed: your note ("Slow").',
      "The rating was 2 before.",
    ]);
  });

  it("says when the day was not saved", async () => {
    const { add, set } = await setup();
    const id = await add();
    expect((await set(id, "reading")).data.notes).toEqual([]);
    expect((await set(id, "reading")).data.notes).toEqual([]);
    const later = await set(id, "reading", { day: "2020-04-01" });
    expect(later.data.notes).toEqual([
      "It is recorded as started on 2020-03-01; 2020-04-01 was not saved.",
    ]);
  });

  it.each([
    { status: "reading", day: "2020-01-02", notes: [] },
    {
      status: "reading",
      day: "2020-05-01",
      notes: [
        "It is recorded as started on 2020-01-02; 2020-05-01 was not saved.",
      ],
    },
    { status: "want", day: "2020-05-01", notes: [] },
  ])(
    "undoes a finish to $status on $day with the notes it needs",
    async ({ status, day, notes }) => {
      const { add, set } = await setup();
      const id = await add();
      await set(id, "reading", { day: "2020-01-02" });
      await set(id, "read", { day: "unknown" });
      const { data } = await set(id, status, { day, undoFinish: true });
      expect(data.notes).toEqual(notes);
    },
  );

  it("names every entry that undoing a finish deletes", async () => {
    const { add, set, log, state } = await setup();
    const id = await add({ duration: 12_300_000 });
    await set(id, "reading", { day: "2020-01-02" });
    await log(id, { day: "2020-03-01", time: "3:25" });
    await log(id, { day: "2020-03-01", page: 412 });
    const asked = await set(id, "reading", { undoFinish: true });
    expect(asked.data.message).toContain(
      "the entries at the end of the book (page 412, time 3:25:00)",
    );
    await set(id, "reading", { undoFinish: true, confirmLoss: true });
    expect((await state(id)).current.entries).toEqual([]);
  });

  it("says what was done when the review fails", async () => {
    const { add, set, state, breakOn } = await setup();
    const id = await add();
    breakOn("update of rating on reading");
    const { isError, data } = await set(id, "read", { rating: 4 });
    expect(isError).toBe(true);
    expect(data.error.message).toContain(
      "The book was marked as read, but the rating and note were not saved",
    );
    expect((await state(id)).current).toMatchObject({
      status: "read",
      rating: null,
    });
  });
});

describe("list_reading", () => {
  it("answers each list, a page at a time", async () => {
    const { app, token, add, set, log, call, send } = await setup();
    const current = await add({ title: "Current" });
    await set(current, "reading", { day: "2020-01-02" });
    await log(current, { time: "1:00" });
    const owned = await add({ title: "Owned" });
    await set(owned, "want");
    await send("/loans/borrowed", {
      bookId: owned,
      contact: { name: "Lena" },
      startedOn: "2020-01-02",
    });
    const wished = await add({ title: "Wished", copy: {} });
    await set(wished, "want");
    const { copies } = await send(`/books/${wished}`, undefined, "GET");
    await app.request(`/api/v1/books/${wished}/copies/${copies[0].id}`, {
      method: "DELETE",
      token,
    });
    for (const title of ["Dated 1", "Dated 2"]) {
      await set(await add({ title }), "read", { rating: 5 });
    }
    await set(await add({ title: "Old" }), "read", { day: "unknown" });
    await set(await add({ title: "Left" }), "abandoned");

    const list = async (args: object) =>
      (await call("list_reading", args)).data;
    const titles = async (args: object) =>
      (await list(args)).books.map((b: { title: string }) => b.title);

    expect(await list({ list: "reading" })).toEqual({
      books: [
        {
          id: current,
          title: "Current",
          authors: [],
          startedOn: "2020-01-02",
          time: "1:00:00",
          pageCount: 412,
          length: "3:25:00",
          inLibrary: true,
        },
      ],
      total: 1,
      nextCursor: null,
    });
    expect((await list({ list: "want_at_hand" })).books).toEqual([
      expect.objectContaining({
        title: "Owned",
        borrowedFrom: { name: "Lena" },
      }),
    ]);
    expect(await titles({ list: "wishlist" })).toEqual(["Wished"]);
    expect(await titles({ list: "abandoned" })).toEqual(["Left"]);
    expect(await titles({ list: "finished", year: "undated" })).toEqual([
      "Old",
    ]);
    const first = await list({ list: "finished", year: 2020, limit: 1 });
    expect(first.total).toBe(2);
    expect(first.books[0].rating).toBe(5);
    const next = await list({
      list: "finished",
      year: 2020,
      limit: 1,
      cursor: first.nextCursor,
    });
    expect(next.books).toHaveLength(1);
    expect(next.books[0].id).not.toBe(first.books[0].id);
  });

  it("needs a year for the finished books", async () => {
    const { call } = await setup();
    const { data } = await call("list_reading", { list: "finished" });
    expect(data.error.code).toBe("validation_failed");
  });
});
