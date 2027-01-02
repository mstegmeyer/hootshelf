import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Db } from "../../db/client.ts";
import {
  bookFile,
  book as bookRow,
  reading,
  readingProgress,
} from "../../db/schema.ts";
import { testClock } from "../../test/clock.ts";
import { clientToday as today } from "../../test/dates.ts";
import { type State, setup } from "./test-setup.ts";

describe("reading status", () => {
  it("creates a row for any status chosen from no status", async () => {
    const { addBook, setStatus, finish, state } = await setup();
    const [want, reading, abandoned, read] = await Promise.all(
      ["Want", "Reading", "Abandoned", "Read"].map((title) =>
        addBook({ title, copy: {} }),
      ),
    );

    expect(await state(want as string)).toEqual({
      current: null,
      earlier: [],
      onWishlist: false,
      borrowedFrom: null,
    });
    await setStatus(want as string, "want");
    await setStatus(reading as string, "reading");
    await setStatus(abandoned as string, "abandoned");
    await finish(read as string, "2026-03-04");

    expect((await state(want as string)).current).toMatchObject({
      status: "want",
      startedOn: null,
      endedOn: null,
    });
    expect((await state(reading as string)).current).toMatchObject({
      status: "reading",
      startedOn: today(),
    });
    expect((await state(abandoned as string)).current).toMatchObject({
      status: "abandoned",
      endedOn: today(),
    });
    expect((await state(read as string)).current).toMatchObject({
      status: "read",
      startedOn: null,
      endedOn: "2026-03-04",
    });
  });

  it("switches between want, reading and abandoned on the same row", async () => {
    const { addBook, setStatus, progress, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });

    await setStatus(book, "want");
    await setStatus(book, "reading");
    await progress(book, "2026-11-01", 120);
    await setStatus(book, "abandoned");
    let result = await state(book);
    expect(result.earlier).toEqual([]);
    expect(result.current).toMatchObject({
      status: "abandoned",
      startedOn: today(),
      endedOn: today(),
      page: 120,
    });

    await setStatus(book, "reading");
    result = await state(book);
    expect(result.earlier).toEqual([]);
    expect(result.current).toMatchObject({
      status: "reading",
      startedOn: today(),
      endedOn: null,
      page: 120,
    });
  });

  it("starts a re-read after a finished read and keeps the history", async () => {
    const { addBook, setStatus, finish, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2019-03-10");

    await setStatus(book, "reading", "2026-10-01");
    let result = await state(book);
    expect(result.current).toMatchObject({
      status: "reading",
      startedOn: "2026-10-01",
      page: null,
    });
    expect(result.earlier).toMatchObject([
      { status: "read", endedOn: "2019-03-10" },
    ]);

    await finish(book, "2026-11-01");
    await setStatus(book, "want");
    result = await state(book);
    expect(result.current).toMatchObject({ status: "want" });
    expect(result.earlier.map((r) => r.endedOn)).toEqual([
      "2026-11-01",
      "2019-03-10",
    ]);
  });

  it("takes the start and abandon dates from the caller", async () => {
    const { addBook, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const put = (status: string, date: string) =>
      call(`/reading/books/${book}`, "PUT", { status, date });

    await put("reading", "2026-11-13");
    await put("abandoned", "2026-11-15");
    expect((await state(book)).current).toMatchObject({
      status: "abandoned",
      startedOn: "2026-11-13",
      endedOn: "2026-11-15",
    });
    expect((await put("reading", "13.11.2026")).status).toBe(400);
  });

  it("changes or forgets the start date of the current read", async () => {
    const { addBook, setStatus, finish, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const startDate = (date: string | null) =>
      call(`/reading/books/${book}/start-date`, "PUT", { date });
    expect((await startDate("2026-10-01")).status).toBe(404);

    await finish(book, "2019-03-10");
    await setStatus(book, "reading");
    expect((await startDate("2026-10-01")).body).toMatchObject({
      current: { status: "reading", startedOn: "2026-10-01" },
      earlier: [{ status: "read", startedOn: null }],
    });
    await startDate(null);
    expect((await state(book)).current?.startedOn).toBeNull();
    expect((await startDate("1.10.2026")).status).toBe(400);
  });

  it("refuses to abandon a finished book", async () => {
    const { addBook, setStatus, finish } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-01-02");
    expect((await setStatus(book, "abandoned")).status).toBe(409);
  });

  it("finishes with or without a date and ends on the last page", async () => {
    const { addBook, setStatus, finish, progress, state, call } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await progress(book, "2026-11-01", 200);

    await finish(book, "2026-11-10");
    expect((await state(book)).current).toMatchObject({
      status: "read",
      endedOn: "2026-11-10",
      page: 600,
    });

    // Changing the date moves the final entry; not remembering removes it.
    await finish(book, "2026-11-12");
    const stats = async () =>
      (await call("/statistics?year=2026&today=2026-12-31")).body
        .pagesPerMonth[10];
    expect(await stats()).toBe(600);
    await finish(book, null);
    expect((await state(book)).current).toMatchObject({
      status: "read",
      endedOn: null,
      page: 200,
    });
    expect(await stats()).toBe(200);
  });

  it("finishing without entries counts as time when the audiobook is the book's only form", async () => {
    const { addBook, finish, state, db } = await setup();
    const addAudio = (bookId: string) =>
      db
        .insert(bookFile)
        .values({
          bookId,
          format: "audio",
          path: `Audio ${bookId}`,
          size: 1,
          sha256: bookId,
          uploadSha256: bookId,
        })
        .run();
    const listened = await addBook({
      title: "Heard",
      pageCount: 300,
      duration: 3_600_000,
    });
    addAudio(listened);
    await finish(listened, "2026-11-10");
    expect((await state(listened)).current).toMatchObject({
      time: 3_600_000,
      page: null,
    });

    const both = await addBook({
      title: "Both",
      pageCount: 300,
      duration: 3_600_000,
      copy: {},
    });
    addAudio(both);
    await finish(both, "2026-11-10");
    expect((await state(both)).current).toMatchObject({
      page: 300,
      time: null,
    });
  });

  it("saves the page count when finishing a book without one", async () => {
    const { addBook, finish, state, call } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-11-10", 412);
    expect((await call(`/books/${book}`)).body.pageCount).toBe(412);
    expect((await state(book)).current?.page).toBe(412);
  });

  it("saves the duration when finishing a book without one", async () => {
    const { addBook, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const hours = 3_600_000;
    const res = await call(`/reading/books/${book}/finish`, "POST", {
      date: "2026-11-10",
      duration: 21 * hours,
    });
    expect(res.status).toBe(200);
    expect((await call(`/books/${book}`)).body.duration).toBe(21 * hours);
    expect((await state(book)).current?.time).toBe(21 * hours);
  });
});

describe("requests sent again or late", () => {
  it("creates a read-through once when a status with an id is sent again", async () => {
    const { addBook, finish, call, state, db } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const id = crypto.randomUUID();
    const send = () =>
      call(`/reading/books/${book}`, "PUT", {
        status: "reading",
        date: "2026-11-01",
        id,
        ifCurrent: null,
      });

    expect((await send()).body.current).toMatchObject({
      id,
      status: "reading",
    });
    expect((await send()).status).toBe(200);
    await finish(book, "2026-11-10");
    expect((await send()).status).toBe(200);
    expect(db.select().from(reading).all()).toHaveLength(1);
    expect((await state(book)).current).toMatchObject({ status: "read" });
  });

  it("changes the status once when it is sent again with ifCurrent", async () => {
    const { addBook, setStatus, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const { id } = (await setStatus(book, "want")).body.current;
    const send = () =>
      call(`/reading/books/${book}`, "PUT", {
        status: "reading",
        date: "2026-11-01",
        ifCurrent: { id, status: "want" },
      });

    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(await state(book)).toMatchObject({
      current: { status: "reading", startedOn: "2026-11-01" },
      earlier: [],
    });
  });

  it("refuses a status change made while another read-through was current", async () => {
    const { addBook, setStatus, finish, call, state, db } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const { id } = (await setStatus(book, "want")).body.current;
    await finish(book, "2026-11-10");
    const send = (body: object) =>
      call(`/reading/books/${book}`, "PUT", {
        status: "reading",
        date: "2026-11-12",
        ...body,
      });

    const outdated = await send({ ifCurrent: { id, status: "want" } });
    expect(outdated.status).toBe(409);
    expect(outdated.body.error.code).toBe("reading_changed");
    const none = await send({ ifCurrent: null });
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe("reading_changed");
    expect(db.select().from(reading).all()).toHaveLength(1);

    expect((await send({})).status).toBe(200);
    expect(await state(book)).toMatchObject({
      current: { status: "reading" },
      earlier: [{ status: "read", endedOn: "2026-11-10" }],
    });
  });

  it("finishes once when a finish is sent again", async () => {
    const { addBook, setStatus, call, db } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    const { id } = (await setStatus(book, "reading", "2026-11-01")).body
      .current;
    const send = () =>
      call(`/reading/books/${book}/finish`, "POST", {
        date: "2026-11-10",
        ifCurrent: { id, status: "reading" },
      });

    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(db.select().from(readingProgress).all()).toMatchObject([
      { readingId: id, date: "2026-11-10", page: 600 },
    ]);

    const other = await addBook({ title: "Momo", copy: {} });
    const created = {
      date: "2026-11-10",
      id: crypto.randomUUID(),
      ifCurrent: null,
    };
    const create = () =>
      call(`/reading/books/${other}/finish`, "POST", created);
    expect((await create()).status).toBe(200);
    expect((await create()).status).toBe(200);
    expect(
      db.select().from(reading).where(eq(reading.bookId, other)).all(),
    ).toMatchObject([{ id: created.id, status: "read" }]);
  });

  it("refuses a finish made while the reading was different", async () => {
    const { addBook, setStatus, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const { id } = (await setStatus(book, "reading")).body.current;
    await setStatus(book, "abandoned");

    const res = await call(`/reading/books/${book}/finish`, "POST", {
      date: "2026-11-10",
      ifCurrent: { id, status: "reading" },
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("reading_changed");
    expect((await state(book)).current).toMatchObject({ status: "abandoned" });
  });
});

describe("undoing a finish", () => {
  const reopen = (
    call: Awaited<ReturnType<typeof setup>>["call"],
    bookId: string,
    body: Record<string, unknown>,
  ) => call(`/reading/books/${bookId}/reopen`, "POST", body);

  /** "Not finished yet" keeps the format the finish filled in. */
  const withFormat = (before: State, format: string) => ({
    ...before,
    current: { ...before.current, format },
  });

  it("puts the reading back as it was before the finish", async () => {
    const { addBook, setStatus, progress, finish, call, state, db } =
      await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await progress(book, "2026-11-01", 120);
    await progress(book, "2026-11-10", 200);
    const before = await state(book);
    const stats = async () =>
      (await call("/statistics?year=2026&today=2026-12-31")).body;

    await finish(book, "2026-11-10");
    expect((await stats()).booksFinished).toBe(1);

    const res = await reopen(call, book, { status: "reading" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(withFormat(before, "print"));
    expect(
      db
        .select({ date: readingProgress.date, page: readingProgress.page })
        .from(readingProgress)
        .orderBy(readingProgress.page)
        .all(),
    ).toEqual([
      { date: "2026-11-01", page: 120 },
      { date: "2026-11-10", page: 200 },
    ]);
    const after = await stats();
    expect(after.booksFinished).toBe(0);
    expect(after.allTime).toBe(0);
    expect(after.pagesRead).toBe(200);
  });

  it("puts a wanted book back on the list", async () => {
    const { addBook, setStatus, finish, call, state } = await setup();
    const book = await addBook({ title: "Momo", pageCount: 300, copy: {} });
    await setStatus(book, "want");
    const before = await state(book);
    await finish(book, "2026-11-10");

    expect((await reopen(call, book, { status: "want" })).body).toEqual(before);
  });

  it("asks a wanted book's format anew on the next finish", async () => {
    const { addBook, setStatus, finish, call, state, db } = await setup();
    const book = await addBook({ title: "Momo", pageCount: 300, copy: {} });
    await setStatus(book, "want");
    await finish(book, "2026-11-10");
    await reopen(call, book, { status: "want" });
    expect((await state(book)).current?.format).toBeNull();

    db.insert(bookFile)
      .values({
        bookId: book,
        format: "epub",
        path: "momo.epub",
        size: 1,
        sha256: "momo",
        uploadSha256: "momo",
      })
      .run();
    await setStatus(book, "reading", "2026-11-11");
    await call(`/reading/books/${book}/progress`, "POST", {
      date: "2026-11-11",
      page: 100,
      automatic: true,
    });
    await finish(book, "2026-11-12");
    expect((await state(book)).current?.format).toBe("ebook");
  });

  it("refuses a book that is not finished", async () => {
    const { addBook, setStatus, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const none = await reopen(call, book, { status: "reading" });
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe("not_finished");

    await setStatus(book, "reading");
    const reading = await reopen(call, book, { status: "want" });
    expect(reading.status).toBe(409);
    expect(reading.body.error.code).toBe("not_finished");
    expect((await state(book)).current).toMatchObject({ status: "reading" });
  });

  it("changes nothing when sent again", async () => {
    const { addBook, setStatus, progress, finish, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await progress(book, "2026-11-10", 400);
    const { id } = (await finish(book, "2026-11-10")).body.current;
    const send = () =>
      reopen(call, book, {
        status: "reading",
        ifCurrent: { id, status: "read" },
      });

    expect((await send()).status).toBe(200);
    expect((await state(book)).current).toMatchObject({
      status: "reading",
      page: 400,
    });
    // The page reached later must stay when the undo arrives again.
    await progress(book, "2026-11-11", 450);
    expect((await send()).status).toBe(200);
    expect((await state(book)).current).toMatchObject({
      id,
      status: "reading",
      endedOn: null,
      page: 450,
    });

    // A different status than the one already applied: the reading changed.
    const other = await reopen(call, book, {
      status: "want",
      ifCurrent: { id, status: "read" },
    });
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe("reading_changed");
  });
});

describe("clearing the status", () => {
  it("falls back to the earlier finished read", async () => {
    const { addBook, setStatus, finish, progress, clear, state } =
      await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await finish(book, "2019-03-10");
    await setStatus(book, "reading");
    await progress(book, "2026-11-01", 100);

    expect((await clear(book)).body).toEqual({ bookKept: true });
    expect(await state(book)).toMatchObject({
      current: { status: "read", endedOn: "2019-03-10", page: 600 },
      earlier: [],
    });
  });

  it("deletes a book nothing refers to any more", async () => {
    const { addBook, setStatus, clear, call } = await setup();
    const owned = await addBook({ title: "Owned", copy: {} });
    const outside = await addBook({ title: "Outside" });
    await setStatus(owned, "want");
    await setStatus(outside, "want");

    expect((await clear(owned)).body).toEqual({ bookKept: true });
    expect((await clear(outside)).body).toEqual({ bookKept: false });
    expect((await call(`/books/${outside}`)).status).toBe(404);
    expect((await clear(owned)).status).toBe(404);
  });

  it("keeps a book another member still reads", async () => {
    const { addBook, setStatus, addMember, clear } = await setup();
    const book = await addBook({ title: "Outside" });
    const ben = await addMember("Ben", "ben@example.com");
    await setStatus(book, "want");
    await ben.setStatus(book, "reading");
    expect((await clear(book)).body).toEqual({ bookKept: true });
  });

  it("leaves a reading alone that is no longer the one that was seen", async () => {
    const { addBook, setStatus, finish, state, call } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await setStatus(book, "want");
    const wanted = (await state(book)).current?.id;
    const clearSeen = (status: string) =>
      call(
        `/reading/books/${book}?readingId=${wanted}&status=${status}`,
        "DELETE",
      );

    await setStatus(book, "reading");
    const refused = await clearSeen("want");
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("reading_changed");
    expect((await state(book)).current?.status).toBe("reading");

    await finish(book, today());
    await setStatus(book, "reading");
    expect((await clearSeen("reading")).status).toBe(409);
    expect((await state(book)).earlier).toHaveLength(1);
  });

  it("clears the reading that was seen", async () => {
    const { addBook, setStatus, state, call } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await setStatus(book, "reading");
    const id = (await state(book)).current?.id;
    const path = `/reading/books/${book}?readingId=${id}&status=reading`;
    expect((await call(path, "DELETE")).body).toEqual({ bookKept: true });
    expect((await call(path, "DELETE")).status).toBe(404);
  });
});

describe("listening time", () => {
  it("finishes in the unit of the latest entry", async () => {
    const { addBook, setStatus, finish, call, db } = await setup();
    const id = await addBook({ title: "Heard", duration: 36_000_000 });
    await setStatus(id, "reading", "2026-11-01");
    await call(`/reading/books/${id}/progress`, "POST", {
      date: "2026-11-01",
      time: 28_800_000,
    });
    const entries = () =>
      db
        .select({
          date: readingProgress.date,
          page: readingProgress.page,
          time: readingProgress.time,
        })
        .from(readingProgress)
        .orderBy(readingProgress.date)
        .all();

    await finish(id, "2026-11-10");
    expect(entries()).toEqual([
      { date: "2026-11-01", page: null, time: 28_800_000 },
      { date: "2026-11-10", page: null, time: 36_000_000 },
    ]);
    await finish(id, "2026-11-12");
    expect(entries().at(-1)).toEqual({
      date: "2026-11-12",
      page: null,
      time: 36_000_000,
    });
    expect(entries()).toHaveLength(2);
  });

  it("keeps the time when a finished book gets another day or is finished again", async () => {
    const { addBook, setStatus, finish, call, db } = await setup();
    const id = await addBook({
      title: "Both",
      pageCount: 896,
      duration: 36_000_000,
    });
    const heard = (date: string) =>
      call(`/reading/books/${id}/progress`, "POST", {
        date,
        time: 36_000_000,
      });
    const entries = () =>
      db
        .select({ page: readingProgress.page, time: readingProgress.time })
        .from(readingProgress)
        .all();
    await setStatus(id, "reading", "2026-11-01");
    await heard("2026-11-10");
    await finish(id, "2026-11-10");
    await finish(id, "2026-11-09");
    expect(entries()).toEqual([{ page: null, time: 36_000_000 }]);

    await call(`/reading/books/${id}/reopen`, "POST", { status: "reading" });
    // What the phone's `finishAgain` sends.
    await heard("2026-11-09");
    await finish(id, "2026-11-09");
    expect(entries()).toEqual([{ page: null, time: 36_000_000 }]);
  });

  it("keeps the time of a listened book whose day was forgotten for a while", async () => {
    const { addBook, setStatus, finish, call, db } = await setup();
    const id = await addBook({
      title: "Both",
      pageCount: 896,
      duration: 36_000_000,
    });
    await setStatus(id, "reading", "2026-11-01");
    await call(`/reading/books/${id}/progress`, "POST", {
      date: "2026-11-10",
      time: 36_000_000,
    });
    await finish(id, "2026-11-10");
    await finish(id, null);
    await finish(id, "2026-11-11");
    expect(
      db
        .select({ page: readingProgress.page, time: readingProgress.time })
        .from(readingProgress)
        .all(),
    ).toEqual([{ page: null, time: 36_000_000 }]);
  });

  it("finishes without entries in the unit the book has", async () => {
    const { addBook, finish, db } = await setup();
    const heard = await addBook({ title: "Heard", duration: 36_000_000 });
    const both = await addBook({
      title: "Both",
      pageCount: 400,
      duration: 36_000_000,
    });
    await finish(heard, "2026-11-10");
    await finish(both, "2026-11-10");
    const entries = db
      .select({ page: readingProgress.page, time: readingProgress.time })
      .from(readingProgress)
      .all();
    expect(entries).toEqual([
      { page: null, time: 36_000_000 },
      { page: 400, time: null },
    ]);
  });
});

describe("reviews", () => {
  type Call = Awaited<ReturnType<typeof setup>>["call"];
  const review = (call: Call, bookId: string, body: Record<string, unknown>) =>
    call(`/reading/books/${bookId}/review`, "PUT", body);
  const reopen = (call: Call, bookId: string, status: string) =>
    call(`/reading/books/${bookId}/reopen`, "POST", { status });

  it("sets, changes and clears a review of a finished book", async () => {
    const { addBook, finish, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-03-01");
    expect((await state(book)).current).toMatchObject({
      rating: null,
      note: null,
    });

    const set = await review(call, book, { rating: 4, note: "  Sand!  " });
    expect(set.status).toBe(200);
    expect(set.body.current).toMatchObject({
      status: "read",
      rating: 4,
      note: "Sand!",
    });
    expect((await state(book)).current).toMatchObject({
      rating: 4,
      note: "Sand!",
    });

    const changed = await review(call, book, { rating: 5, note: null });
    expect(changed.body.current).toMatchObject({ rating: 5, note: null });
    const blank = await review(call, book, { rating: null, note: "   " });
    expect(blank.body.current).toMatchObject({ rating: null, note: null });
  });

  it("keeps the field a change leaves out", async () => {
    const { addBook, finish, call } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-03-01");
    await review(call, book, { rating: 4, note: "Sand!" });

    const rated = await review(call, book, { rating: 2 });
    expect(rated.body.current).toMatchObject({ rating: 2, note: "Sand!" });
    const noted = await review(call, book, { note: "Worms" });
    expect(noted.body.current).toMatchObject({ rating: 2, note: "Worms" });
    const nothing = await review(call, book, {});
    expect(nothing.status).toBe(200);
    expect(nothing.body.current).toMatchObject({ rating: 2, note: "Worms" });
    const cleared = await review(call, book, { note: null });
    expect(cleared.body.current).toMatchObject({ rating: 2, note: null });
  });

  it("refuses a rating outside 1 to 5 and a note over 2000 characters", async () => {
    const { addBook, finish, call } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-03-01");

    for (const rating of [0, 6, 2.5]) {
      const res = await review(call, book, { rating, note: null });
      expect(res.status, `rating ${rating}`).toBe(400);
      expect(res.body.error.code).toBe("validation_failed");
    }
    const long = await review(call, book, {
      rating: null,
      note: "x".repeat(2001),
    });
    expect(long.status).toBe(400);
    const full = await review(call, book, {
      rating: null,
      note: "x".repeat(2000),
    });
    expect(full.status).toBe(200);
  });

  it("refuses a book that is not finished or abandoned", async () => {
    const { addBook, setStatus, finish, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const none = await review(call, book, { rating: 3, note: null });
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe("not_finished");

    await setStatus(book, "reading");
    const reading = await review(call, book, { rating: 3, note: null });
    expect(reading.status).toBe(409);
    expect(reading.body.error.code).toBe("not_finished");

    await setStatus(book, "abandoned");
    expect((await review(call, book, { rating: 2, note: "Dry" })).status).toBe(
      200,
    );
    expect((await state(book)).current).toMatchObject({
      status: "abandoned",
      rating: 2,
    });
    const other = await addBook({ title: "Momo", copy: {} });
    await finish(other, "2026-03-01");
    expect((await review(call, other, { rating: 5, note: null })).status).toBe(
      200,
    );
  });

  const reviewOf = (db: Db, id: string | undefined) =>
    db
      .select({ rating: reading.rating, note: reading.note })
      .from(reading)
      .where(eq(reading.id, id ?? ""))
      .get();
  const good = { rating: 4, note: "Good" };
  const none = { rating: null, note: null };

  it("keeps the review of a book that is not finished yet, and shows it again once it is", async () => {
    const { addBook, finish, call, state, db } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-03-01");
    await review(call, book, good);

    const reopened = await reopen(call, book, "reading");
    expect(reopened.body.current).toMatchObject({
      status: "reading",
      endedOn: null,
      ...none,
    });
    expect(reviewOf(db, reopened.body.current.id)).toEqual(good);

    await finish(book, "2026-03-05");
    expect((await state(book)).current).toMatchObject({
      status: "read",
      endedOn: "2026-03-05",
      ...good,
    });
  });

  it("shows nobody the rating of a book that is being read", async () => {
    const { addBook, finish, call, addMember } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-03-01");
    await review(call, book, good);
    const ben = await addMember("Ben", "ben@example.com");
    const others = async () =>
      (await ben.call(`/reading/books/${book}/household`)).body.items;
    const average = async () =>
      (await call("/statistics?year=2026&today=2026-12-31")).body.averageRating;
    expect(await others()).toMatchObject([{ status: "read", ...good }]);
    expect(await average()).toBe(4);

    await reopen(call, book, "reading");
    expect(await others()).toMatchObject([{ status: "reading", ...none }]);
    expect((await call("/reading/current")).body.items).toMatchObject([none]);
    expect(await average()).toBeNull();
  });

  it("forgets the review of a book that is wanted again", async () => {
    const { addBook, finish, call, db } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-03-01");
    await review(call, book, good);
    const wanted = await reopen(call, book, "want");
    expect(reviewOf(db, wanted.body.current.id)).toEqual(none);
  });

  it("keeps the review of an abandoned book on every way back", async () => {
    const { addBook, setStatus, finish, call } = await setup();
    const book = await addBook({ title: "Momo", copy: {} });
    await setStatus(book, "abandoned");
    const { id } = (await review(call, book, good)).body.current;
    for (const status of ["reading", "want", "reading"]) {
      const { current } = (await setStatus(book, status)).body;
      expect(current).toMatchObject({ id, status, ...none });
    }
    expect((await setStatus(book, "abandoned")).body.current).toMatchObject({
      id,
      ...good,
    });
    await setStatus(book, "reading");
    expect((await finish(book, null)).body.current).toMatchObject({
      id,
      ...good,
    });
  });

  it("reviews the read-through it names and keeps the others", async () => {
    const { addBook, setStatus, finish, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const first = (await finish(book, "2025-03-01")).body.current.id;
    await setStatus(book, "reading");
    const earlier = await state(book);
    expect(earlier.earlier).toHaveLength(1);

    const res = await review(call, book, {
      rating: 5,
      note: "Better the second time",
      readingId: first,
    });
    expect(res.status).toBe(200);
    expect(res.body.current).toMatchObject({ status: "reading", rating: null });
    expect(res.body.earlier).toMatchObject([
      { status: "read", rating: 5, note: "Better the second time" },
    ]);

    const gone = await review(call, book, {
      rating: 1,
      note: null,
      readingId: "unknown",
    });
    expect(gone.status).toBe(409);
    expect(gone.body.error.code).toBe("reading_changed");
  });

  it("does not let a member review another member's reading", async () => {
    const { addBook, finish, addMember } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const id = (await finish(book, "2026-03-01")).body.current.id;
    const ben = await addMember("Ben", "ben@example.com");
    const res = await review(ben.call, book, {
      rating: 1,
      note: null,
      readingId: id,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("reading_changed");
  });

  it("changes nothing more when sent again with ifCurrent, and refuses another current read", async () => {
    const { addBook, setStatus, finish, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const { id } = (await finish(book, "2026-03-01")).body.current;
    const send = () =>
      review(call, book, {
        rating: 3,
        note: "Fine",
        ifCurrent: { id, status: "read" },
      });
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect((await state(book)).current).toMatchObject({
      id,
      rating: 3,
      note: "Fine",
    });

    await setStatus(book, "reading");
    const late = await send();
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe("reading_changed");
  });

  it("shows ratings and notes in the household and the finished list", async () => {
    const { addBook, finish, addMember, call } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const ben = await addMember("Ben", "ben@example.com");
    await finish(book, "2026-01-01");
    await ben.finish(book, "2026-02-01");
    await review(ben.call, book, { rating: 4, note: "Loved the worms" });

    expect((await call(`/reading/books/${book}/household`)).body).toMatchObject(
      {
        items: [{ user: { name: "Ben" }, rating: 4, note: "Loved the worms" }],
      },
    );
    const mine = (await ben.call("/reading/finished?year=2026")).body;
    expect(mine.items).toMatchObject([{ rating: 4, note: "Loved the worms" }]);
    const admins = (await call("/reading/finished?year=2026")).body;
    expect(admins.items).toMatchObject([{ rating: null, note: null }]);
  });
});

describe("edge cases", () => {
  it("starts a fresh read-through when moving from abandoned to want", async () => {
    const { addBook, setStatus, progress, state } = await setup();
    const book = await addBook({
      title: "Fresh Try",
      pageCount: 300,
      copy: {},
    });
    await setStatus(book, "reading", "2026-10-01");
    await progress(book, "2026-10-05", 80);
    await setStatus(book, "abandoned", "2026-10-10");

    await setStatus(book, "want", "2026-11-01");
    const result = await state(book);
    expect(result.current).toMatchObject({
      status: "want",
      startedOn: null,
      endedOn: null,
      page: null,
    });
    expect(result.earlier).toMatchObject([
      { status: "abandoned", endedOn: "2026-10-10" },
    ]);
  });

  it("rejects endedOn before startedOn with 400 ends_before_start", async () => {
    const { addBook, setStatus, finish, call } = await setup();
    const book = await addBook({ title: "Chronology", copy: {} });
    await setStatus(book, "reading", "2026-11-10");

    const earlyFinish = await finish(book, "2026-11-01");
    expect(earlyFinish.status).toBe(400);
    expect(earlyFinish.body.error.code).toBe("ends_before_start");

    const earlyAbandon = await setStatus(book, "abandoned", "2026-11-05");
    expect(earlyAbandon.status).toBe(400);
    expect(earlyAbandon.body.error.code).toBe("ends_before_start");

    expect((await finish(book, "2026-11-15")).status).toBe(200);
    const lateStart = await call(`/reading/books/${book}/start-date`, "PUT", {
      date: "2026-11-20",
    });
    expect(lateStart.status).toBe(400);
    expect(lateStart.body.error.code).toBe("ends_before_start");
  });

  it("refuses a day no time zone has reached yet", async () => {
    // 2026-06-10 23:30 UTC is already 2026-06-11 in UTC+14.
    const clock = testClock(Date.UTC(2026, 5, 10, 23, 30));
    const { addBook, setStatus, finish, progress, call } = await setup(clock);
    const book = await addBook({ title: "Soon", pageCount: 600, copy: {} });
    const refused = (res: { status: number; body: unknown }) => {
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: "day_in_future" } });
    };

    refused(await setStatus(book, "reading", "2026-06-12"));
    expect((await setStatus(book, "reading", "2026-06-11")).status).toBe(200);

    refused(await progress(book, "2026-06-13", 10));
    expect((await progress(book, "2026-06-11", 10)).status).toBe(200);
    refused(
      await call(`/reading/books/${book}/progress`, "POST", {
        date: "2030-01-01",
        page: 20,
        automatic: true,
      }),
    );

    refused(
      await call(`/reading/books/${book}/start-date`, "PUT", {
        date: "2026-06-12",
      }),
    );
    expect(
      (
        await call(`/reading/books/${book}/start-date`, "PUT", {
          date: "2026-06-11",
        })
      ).status,
    ).toBe(200);

    refused(await finish(book, "2026-06-13"));
    expect((await finish(book, "2026-06-11")).status).toBe(200);
    expect((await finish(book, null)).status).toBe(200);
  });
});

describe("the format of a read", () => {
  async function formats() {
    const app = await setup();
    const addFile = (bookId: string, format: "epub" | "audio") =>
      app.db
        .insert(bookFile)
        .values({
          bookId,
          format,
          path: `${format} ${bookId}`,
          size: 1,
          sha256: `${format} ${bookId}`,
          uploadSha256: `${format} ${bookId}`,
        })
        .run();
    const addBook = async (
      forms: ("copy" | "epub" | "audio")[],
      pageCount = 300,
    ) => {
      const bookId = await app.addBook({
        title: "Emma",
        pageCount,
        ...(forms.includes("copy") && { copy: {} }),
      });
      for (const form of forms) {
        if (form !== "copy") addFile(bookId, form);
      }
      return bookId;
    };
    const log = (bookId: string, entry: Record<string, unknown>) =>
      app.call(`/reading/books/${bookId}/progress`, "POST", {
        date: "2026-11-01",
        ...entry,
      });
    const review = (bookId: string, input: Record<string, unknown>) =>
      app.call(`/reading/books/${bookId}/review`, "PUT", input);
    const format = async (bookId: string) =>
      (await app.state(bookId)).current?.format;
    return { ...app, addBook, log, review, format };
  }

  it("is the only form the household has", async () => {
    const { addBook, finish, format } = await formats();
    const copy = await addBook(["copy"]);
    const both = await addBook(["copy", "epub"]);
    const nothing = await addBook([]);
    for (const book of [copy, both, nothing]) await finish(book, "2026-11-02");

    expect(await format(copy)).toBe("print");
    expect(await format(both)).toBeNull();
    expect(await format(nothing)).toBeNull();
  });

  it("counts a borrowed book as print", async () => {
    const { addBook, borrow, finish, format, state } = await formats();
    const borrowed = await addBook([]);
    const alsoEpub = await addBook(["epub"]);
    const returned = await addBook([]);
    borrow(borrowed);
    borrow(alsoEpub);
    borrow(returned, "2026-10-15");
    for (const book of [borrowed, alsoEpub, returned]) {
      await finish(book, null);
    }

    expect(await format(borrowed)).toBe("print");
    expect(await format(alsoEpub)).toBeNull();
    expect(await format(returned)).toBeNull();
    expect((await state(borrowed)).borrowedFrom).toBe("Lena");
    expect((await state(returned)).borrowedFrom).toBeNull();
  });

  it("follows what was logged", async () => {
    const { addBook, setStatus, log, finish, format, db } = await formats();
    const read = await addBook(["copy", "epub"]);
    const thenByHand = await addBook(["copy", "epub"]);
    const listened = await addBook(["copy", "audio"]);
    for (const book of [read, thenByHand, listened]) {
      await setStatus(book, "reading", "2026-11-01");
    }
    await log(read, { page: 40, automatic: true });
    await log(thenByHand, { page: 40, automatic: true });
    await log(thenByHand, { date: "2026-11-02", page: 80 });
    // An audiobook gives its book the length, which the test's file does not.
    db.update(bookRow)
      .set({ duration: 36_000_000 })
      .where(eq(bookRow.id, listened))
      .run();
    await log(listened, { time: 1000 });
    expect(await format(read)).toBeNull();
    for (const book of [read, thenByHand, listened]) {
      await finish(book, "2026-11-03");
    }

    expect(await format(read)).toBe("ebook");
    expect(await format(thenByHand)).toBeNull();
    expect(await format(listened)).toBe("audiobook");
  });

  it("is changed only by the review once the book is read", async () => {
    const { addBook, finish, review, format } = await formats();
    const book = await addBook(["copy"]);
    await finish(book, "2026-11-02");

    expect((await review(book, { format: "vinyl" })).status).toBe(400);
    await review(book, { format: "ebook" });
    await review(book, { rating: 4 });
    expect(await format(book)).toBe("ebook");
    await review(book, { format: null });
    await finish(book, "2026-11-03");
    expect(await format(book)).toBeNull();
  });

  it("stays when the book is not finished yet, not when it is read again", async () => {
    const { addBook, setStatus, finish, review, call, state, format } =
      await formats();
    const book = await addBook(["copy"]);
    await finish(book, "2026-11-02");
    await review(book, { format: "ebook" });
    await call(`/reading/books/${book}/reopen`, "POST", { status: "reading" });
    expect(await format(book)).toBe("ebook");
    await finish(book, "2026-11-03");
    expect(await format(book)).toBe("ebook");

    await setStatus(book, "reading", "2026-11-04");
    expect(await format(book)).toBeNull();
    expect((await state(book)).earlier[0]?.format).toBe("ebook");
  });
});
