import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { Clock } from "../../clock.ts";
import {
  book,
  bookFile,
  contact,
  loan,
  reading,
  readingProgress,
} from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { testClock } from "../../test/clock.ts";
import { clientToday as today } from "../../test/dates.ts";
import type { BookInput } from "../books/service.ts";

type State = {
  current: {
    status: string;
    startedOn: string | null;
    endedOn: string | null;
    page: number | null;
    time?: number | null;
  } | null;
  earlier: { status: string; endedOn: string | null }[];
  onWishlist: boolean;
};

async function setup(clock?: Clock) {
  const app = createTestApp(undefined, { clock });
  const adminToken = await app.setupAdmin();
  const as = (token: string) => {
    const call = async (path: string, method = "GET", body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, { method, token, body });
      return { status: res.status, body: await res.json() };
    };
    const state = async (bookId: string) =>
      (await call(`/reading/books/${bookId}`)).body as State;
    return {
      call,
      state,
      setStatus: (bookId: string, status: string, date = today()) =>
        call(`/reading/books/${bookId}`, "PUT", { status, date }),
      finish: (bookId: string, date: string | null, pageCount?: number) =>
        call(`/reading/books/${bookId}/finish`, "POST", { date, pageCount }),
      progress: (bookId: string, date: string, page: number) =>
        call(`/reading/books/${bookId}/progress`, "POST", { date, page }),
      clear: (bookId: string) => call(`/reading/books/${bookId}`, "DELETE"),
    };
  };
  const admin = as(adminToken);
  /** Without an ownership the book is only in the database, in no list. */
  const addBook = async (input: Record<string, unknown>) => {
    const owned = ["copy", "borrowedFrom", "wantToRead", "upload"];
    if (!owned.some((key) => key in input)) {
      return bareBook(app.db, input as BookInput);
    }
    const res = await admin.call("/books", "POST", input);
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body.id as string;
  };
  const addMember = async (name: string, email: string) => {
    await admin.call("/users", "POST", {
      name,
      email,
      password: "password123",
    });
    const { token } = await app.signIn(email, "password123");
    return as(token ?? "");
  };
  const borrow = (bookId: string, endedOn?: string) => {
    const lender = app.db
      .insert(contact)
      .values({ name: "Lena" })
      .returning()
      .get();
    app.db
      .insert(loan)
      .values({
        direction: "borrowed",
        bookId,
        contactId: lender.id,
        startedOn: "2026-10-01",
        endedOn,
      })
      .run();
  };
  return { ...app, ...admin, addBook, addMember, borrow };
}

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

  it("records progress only while reading and within the book", async () => {
    const { addBook, setStatus, progress, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    expect((await progress(book, "2026-11-01", 10)).status).toBe(409);

    await setStatus(book, "reading");
    expect((await progress(book, "2026-11-01", 601)).status).toBe(400);
    expect((await progress(book, "2026-11-01", 50)).status).toBe(200);
    await progress(book, "2026-11-03", 90);
    expect((await state(book)).current?.page).toBe(90);

    const unknown = await addBook({ title: "No pages", copy: {} });
    await setStatus(unknown, "reading");
    await call(`/reading/books/${unknown}/progress`, "POST", {
      date: "2026-11-01",
      page: 30,
      pageCount: 250,
    });
    expect((await call(`/books/${unknown}`)).body.pageCount).toBe(250);
  });

  it("refuses a page above the page count and keeps the page count", async () => {
    const { addBook, setStatus, progress, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await progress(book, "2026-11-01", 120);

    const refused = await progress(book, "2026-11-02", 99999);
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe("beyond_last_page");
    expect((await call(`/books/${book}`)).body.pageCount).toBe(600);
    expect((await state(book)).current).toMatchObject({
      status: "reading",
      page: 120,
    });
  });

  it("finishes the book on the last page, as finishing does", async () => {
    const { addBook, setStatus, progress, call, state, db } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    const readingId = (await setStatus(book, "reading", "2026-11-01")).body
      .current.id;
    await progress(book, "2026-11-01", 120);

    const res = await progress(book, "2026-11-10", 600);
    expect(res.status).toBe(200);
    expect(res.body.current).toMatchObject({
      id: readingId,
      status: "read",
      startedOn: "2026-11-01",
      endedOn: "2026-11-10",
      page: 600,
    });
    expect(
      db
        .select({ date: readingProgress.date, page: readingProgress.page })
        .from(readingProgress)
        .orderBy(readingProgress.page)
        .all(),
    ).toEqual([
      { date: "2026-11-01", page: 120 },
      { date: "2026-11-10", page: 600 },
    ]);

    // Undoing it takes the final entry back, as after "I finished the book".
    await call(`/reading/books/${book}/reopen`, "POST", {
      status: "reading",
      ifCurrent: { id: readingId, status: "read" },
    });
    expect((await state(book)).current).toMatchObject({
      status: "reading",
      endedOn: null,
      page: 120,
    });
  });

  it("finishes on the page count sent with the last page", async () => {
    const { addBook, setStatus, call, state } = await setup();
    const book = await addBook({ title: "No pages", copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await call(`/reading/books/${book}/progress`, "POST", {
      date: "2026-11-05",
      page: 250,
      pageCount: 250,
    });
    expect((await state(book)).current).toMatchObject({
      status: "read",
      endedOn: "2026-11-05",
    });
  });

  it("refuses the last page dated before the start", async () => {
    const { addBook, setStatus, progress, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-05");
    const res = await progress(book, "2026-11-01", 600);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("ends_before_start");
    expect((await state(book)).current).toMatchObject({
      status: "reading",
      page: null,
    });
  });

  it("does not finish with the last page of an automatic entry or a late one", async () => {
    const { addBook, setStatus, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await call(`/reading/books/${book}/progress`, "POST", {
      date: "2026-11-02",
      page: 600,
      automatic: true,
    });
    expect((await state(book)).current).toMatchObject({
      status: "reading",
      page: 600,
    });

    const abandoned = (await setStatus(book, "abandoned", "2026-11-03")).body
      .current.id;
    await call(`/reading/books/${book}/progress`, "POST", {
      date: "2026-11-03",
      page: 600,
      readingId: abandoned,
    });
    expect((await state(book)).current).toMatchObject({
      status: "abandoned",
    });
  });
});

describe("deleting progress", () => {
  const entryIds = (state: State) =>
    (state.current as unknown as { entries: { id: string }[] }).entries.map(
      (entry) => entry.id,
    );

  it("lists the entries latest first and follows the ones left", async () => {
    const { addBook, setStatus, progress, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await progress(book, "2026-11-01", 50);
    await progress(book, "2026-11-02", 120);
    // A mistyped page on the same day is the latest: it is the furthest.
    await progress(book, "2026-11-02", 412);
    const [typo, second, first] = entryIds(await state(book));
    expect((await state(book)).current).toMatchObject({
      page: 412,
      entries: [
        { id: typo, date: "2026-11-02", page: 412, time: null },
        { id: second, date: "2026-11-02", page: 120, time: null },
        { id: first, date: "2026-11-01", page: 50, time: null },
      ],
    });

    const res = await call(`/reading/books/${book}/progress/${typo}`, "DELETE");
    expect(res.status).toBe(200);
    expect(res.body.current).toMatchObject({ status: "reading", page: 120 });
    expect(entryIds(res.body)).toEqual([second, first]);
  });

  it("reads the book again when its final entry goes", async () => {
    const { addBook, setStatus, progress, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await progress(book, "2026-11-01", 120);
    // The last page finishes the book.
    await progress(book, "2026-11-03", 600);
    await call(`/reading/books/${book}/review`, "PUT", { rating: 4 });
    const [final] = entryIds(await state(book));
    expect((await state(book)).current).toMatchObject({ status: "read" });

    await call(`/reading/books/${book}/progress/${final}`, "DELETE");
    expect((await state(book)).current).toMatchObject({
      status: "reading",
      startedOn: "2026-11-01",
      endedOn: null,
      rating: null,
      page: 120,
    });
  });

  it("keeps the status when an entry other than the final one goes", async () => {
    const { addBook, setStatus, progress, finish, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    await progress(book, "2026-11-01", 120);
    await finish(book, "2026-11-04");
    const [final, earlier] = entryIds(await state(book));

    await call(`/reading/books/${book}/progress/${earlier}`, "DELETE");
    expect((await state(book)).current).toMatchObject({
      status: "read",
      endedOn: "2026-11-04",
      page: 600,
    });
    expect(entryIds(await state(book))).toEqual([final]);
  });

  it("is 404 for another user's entry and an unknown one", async () => {
    const { addBook, setStatus, progress, addMember, call, state } =
      await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading");
    await progress(book, "2026-11-01", 120);
    const [entry] = entryIds(await state(book));
    const ben = await addMember("Ben", "ben@example.com");
    const other = await addBook({ title: "Momo", copy: {} });

    for (const [bookId, id] of [
      [book, entry],
      [book, crypto.randomUUID()],
    ]) {
      const res = await ben.call(
        `/reading/books/${bookId}/progress/${id}`,
        "DELETE",
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("not_found");
    }
    // Under another book, the entry is not found either.
    const { status } = await call(
      `/reading/books/${other}/progress/${entry}`,
      "DELETE",
    );
    expect(status).toBe(404);
    expect((await state(book)).current).toMatchObject({ page: 120 });
  });

  it("changes nothing when the deletion is sent again", async () => {
    const { addBook, setStatus, progress, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading");
    await progress(book, "2026-11-01", 50);
    await progress(book, "2026-11-02", 120);
    const [latest] = entryIds(await state(book));
    const remove = () =>
      call(`/reading/books/${book}/progress/${latest}`, "DELETE");

    expect((await remove()).status).toBe(200);
    const again = await remove();
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe("not_found");
    expect((await state(book)).current).toMatchObject({ page: 50 });
  });
});

describe("requests sent again or late", () => {
  it("records a progress entry once when it is sent twice", async () => {
    const { addBook, setStatus, call, db } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    const other = await addBook({ title: "Momo", copy: {} });
    await setStatus(book, "reading");
    await setStatus(other, "reading");
    const entry = { id: crypto.randomUUID(), date: "2026-11-01", page: 120 };
    const send = (bookId: string) =>
      call(`/reading/books/${bookId}/progress`, "POST", entry);

    expect((await send(book)).status).toBe(200);
    expect((await send(book)).status).toBe(200);
    expect(db.select().from(readingProgress).all()).toMatchObject([
      { id: entry.id, page: 120 },
    ]);
    expect((await send(other)).body.error.code).toBe("id_taken");
  });

  it("adds late progress to the read-through it names", async () => {
    const { addBook, setStatus, finish, clear, addMember, call, state, db } =
      await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    const readingId = (await setStatus(book, "reading", "2026-11-01")).body
      .current.id;
    await finish(book, "2026-11-10");
    const send = (id: string) =>
      call(`/reading/books/${book}/progress`, "POST", {
        date: "2026-11-05",
        page: 300,
        readingId: id,
      });

    expect((await send(readingId)).status).toBe(200);
    expect((await state(book)).current).toMatchObject({ status: "read" });
    expect(
      db
        .select({ page: readingProgress.page })
        .from(readingProgress)
        .where(eq(readingProgress.readingId, readingId))
        .orderBy(readingProgress.page)
        .all(),
    ).toEqual([{ page: 300 }, { page: 600 }]);

    const ben = await addMember("Ben", "ben@example.com");
    const bens = (await ben.setStatus(book, "reading")).body.current.id;
    const foreign = await send(bens);
    expect(foreign.status).toBe(409);
    expect(foreign.body.error.code).toBe("reading_changed");

    await clear(book);
    const cleared = await send(readingId);
    expect(cleared.status).toBe(409);
    expect(cleared.body.error.code).toBe("reading_changed");
  });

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
    expect(res.body).toEqual(before);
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
});

describe("reading lists", () => {
  it("splits want to read into within reach and the wishlist", async () => {
    const { addBook, setStatus, borrow, call } = await setup();
    const owned = await addBook({ title: "Owned", copy: {} });
    const borrowed = await addBook({ title: "Borrowed" });
    const returned = await addBook({ title: "Returned" });
    const wished = await addBook({ title: "Wished" });
    borrow(borrowed);
    borrow(returned, "2026-10-20");
    for (const book of [owned, borrowed, returned, wished]) {
      await setStatus(book, "want");
    }

    const within = (await call("/reading/want?reach=within")).body;
    expect(within.total).toBe(2);
    expect(
      within.items
        .map((i: { book: { title: string }; borrowedFrom: string | null }) => [
          i.book.title,
          i.borrowedFrom,
        ])
        .sort(),
    ).toEqual([
      ["Borrowed", "Lena"],
      ["Owned", null],
    ]);
    const wishlist = (await call("/reading/want?reach=wishlist")).body;
    expect(wishlist.total).toBe(2);
    expect(
      wishlist.items
        .map((i: { book: { title: string } }) => i.book.title)
        .sort(),
    ).toEqual(["Returned", "Wished"]);
  });

  it("says whether the book is on the user's wishlist", async () => {
    const { addBook, setStatus, borrow, call, state } = await setup();
    const wished = await addBook({ title: "Wished" });
    const borrowed = await addBook({ title: "Borrowed" });
    const reading = await addBook({ title: "Reading" });
    const untouched = await addBook({ title: "Untouched" });
    borrow(borrowed);
    for (const book of [wished, borrowed]) await setStatus(book, "want");
    await setStatus(reading, "reading");

    expect((await state(wished)).onWishlist).toBe(true);
    expect((await state(borrowed)).onWishlist).toBe(false);
    expect((await state(reading)).onWishlist).toBe(false);
    expect((await state(untouched)).onWishlist).toBe(false);

    await call(`/books/${wished}/copies`, "POST", {});
    expect((await state(wished)).onWishlist).toBe(false);
  });

  it("pages through finished reads of a year and the undated ones", async () => {
    const { addBook, finish, call } = await setup();
    for (const [title, date] of [
      ["A", "2026-01-05"],
      ["B", "2026-03-01"],
      ["C", "2026-02-11"],
      ["D", "2025-12-31"],
      ["E", null],
    ] as const) {
      await finish(await addBook({ title }), date);
    }

    const first = (await call("/reading/finished?year=2026&limit=2")).body;
    expect(first.total).toBe(3);
    const titles = (body: { items: { book: { title: string } }[] }) =>
      body.items.map((i) => i.book.title);
    expect(titles(first)).toEqual(["B", "C"]);
    const second = (
      await call(
        `/reading/finished?year=2026&limit=2&cursor=${first.nextCursor}`,
      )
    ).body;
    expect(titles(second)).toEqual(["A"]);
    expect(second.nextCursor).toBeNull();

    const undated = (await call("/reading/finished?year=undated")).body;
    expect(titles(undated)).toEqual(["E"]);
    expect(undated.items[0].inLibrary).toBe(false);
  });

  it("lists current and abandoned books with the page reached", async () => {
    const { addBook, setStatus, progress, call } = await setup();
    const now = await addBook({ title: "Now", pageCount: 300, copy: {} });
    const stopped = await addBook({ title: "Stopped", pageCount: 700 });
    await setStatus(now, "reading");
    await progress(now, "2026-11-01", 120);
    await setStatus(stopped, "reading");
    await progress(stopped, "2026-02-01", 148);
    await setStatus(stopped, "abandoned");

    expect((await call("/reading/current")).body.items).toMatchObject([
      { page: 120, inLibrary: true, book: { title: "Now", pageCount: 300 } },
    ]);
    const abandoned = (await call("/reading/abandoned")).body;
    expect(abandoned.total).toBe(1);
    expect(abandoned.items).toMatchObject([
      { page: 148, endedOn: today(), inLibrary: false },
    ]);
  });

  it("names the audiobook of each listed book", async () => {
    const { addBook, setStatus, call, db } = await setup();
    const heard = await addBook({ title: "Heard" });
    const read = await addBook({ title: "Read", copy: {} });
    const audio = db
      .insert(bookFile)
      .values({
        bookId: heard,
        format: "audio",
        path: "Heard",
        size: 1,
        sha256: "heard",
        uploadSha256: "heard",
      })
      .returning()
      .get();
    await setStatus(heard, "reading");
    await setStatus(read, "reading");

    const items = (await call("/reading/current")).body.items;
    expect(items).toMatchObject([
      { book: { title: "Read", audiobookFileId: null, audiobookOnly: false } },
      {
        book: {
          title: "Heard",
          audiobookFileId: audio.id,
          audiobookOnly: true,
        },
      },
    ]);
    await setStatus(heard, "want");
    expect((await call("/reading/want?reach=within")).body.items).toMatchObject(
      [{ book: { title: "Heard", audiobookFileId: audio.id } }],
    );
  });

  it("takes the latest entry of a day as the one further into the book", async () => {
    const { addBook, setStatus, call, db } = await setup();
    const id = await addBook({ title: "Heard", pageCount: 400 });
    db.update(book).set({ duration: 36_000_000 }).where(eq(book.id, id)).run();
    const readingId: string = (await setStatus(id, "reading")).body.current.id;
    db.insert(readingProgress)
      .values([
        { readingId, date: "2026-03-01", page: 120 },
        { readingId, date: "2026-03-01", time: 21_600_000 },
      ])
      .run();

    expect((await call(`/reading/books/${id}`)).body.current).toMatchObject({
      page: null,
      time: 21_600_000,
    });
    expect((await call("/reading/current")).body.items).toMatchObject([
      { page: null, time: 21_600_000, book: { duration: 36_000_000 } },
    ]);
  });
});

describe("listening time", () => {
  it("logs a time while reading and within the book", async () => {
    const { addBook, setStatus, call, state } = await setup();
    const id = await addBook({ title: "Heard" });
    await setStatus(id, "reading");
    const send = (body: Record<string, unknown>, bookId = id) =>
      call(`/reading/books/${bookId}/progress`, "POST", body);

    expect(
      (
        await send({
          date: "2026-11-01",
          time: 3_600_000,
          duration: 36_000_000,
        })
      ).status,
    ).toBe(200);
    expect((await state(id)).current?.time).toBe(3_600_000);
    expect((await call(`/books/${id}`)).body.duration).toBe(36_000_000);

    const tooLong = await send({ date: "2026-11-02", time: 36_000_001 });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.message).toBe("The book is shorter");

    const other = await addBook({ title: "No length" });
    await setStatus(other, "reading");
    const noLength = await send({ date: "2026-11-02", time: 1 }, other);
    expect(noLength.status).toBe(400);
    expect(noLength.body.error.message).toBe("The book has no length");
  });

  it("takes a page or a time, never both or neither", async () => {
    const { addBook, setStatus, call } = await setup();
    const id = await addBook({ title: "Heard", duration: 36_000_000 });
    await setStatus(id, "reading");
    for (const body of [
      { date: "2026-11-01", page: 1, time: 1 },
      { date: "2026-11-01" },
    ]) {
      const res = await call(`/reading/books/${id}/progress`, "POST", body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("validation_failed");
    }
  });

  it("raises an automatic entry only above everything reached", async () => {
    const { addBook, setStatus, progress, call, db } = await setup();
    const id = await addBook({
      title: "Both",
      pageCount: 400,
      duration: 36_000_000,
    });
    await setStatus(id, "reading");
    await progress(id, "2026-11-01", 300);
    const auto = (body: Record<string, unknown>) =>
      call(`/reading/books/${id}/progress`, "POST", {
        date: "2026-11-02",
        ...body,
        automatic: true,
      });
    const entries = () =>
      db
        .select({
          id: readingProgress.id,
          page: readingProgress.page,
          time: readingProgress.time,
        })
        .from(readingProgress)
        .orderBy(readingProgress.date)
        .all();
    const X = crypto.randomUUID();

    await auto({ time: 4_320_000 });
    expect(entries()).toMatchObject([{ page: 300, time: null }]);

    await auto({ id: X, time: 28_800_000 });
    expect(entries()).toMatchObject([
      { page: 300 },
      { id: X, time: 28_800_000 },
    ]);

    await auto({ id: X, time: 30_000_000 });
    expect(entries()).toMatchObject([
      { page: 300 },
      { id: X, time: 30_000_000 },
    ]);

    await auto({ id: X, page: 390 });
    await auto({ page: 310 });
    expect(entries()).toMatchObject([
      { page: 300 },
      { id: X, time: 30_000_000 },
    ]);
  });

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

describe("household reading", () => {
  it("shows the other members' current status", async () => {
    const { addBook, finish, addMember, call } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const ben = await addMember("Ben", "ben@example.com");
    const cleo = await addMember("Cleo", "cleo@example.com");
    await finish(book, "2026-01-01");
    await ben.finish(book, "2024-08-03");
    await ben.setStatus(book, "reading");
    await cleo.finish(book, "2024-08-10");

    expect((await call(`/reading/books/${book}/household`)).body).toMatchObject(
      {
        items: [
          { user: { name: "Ben" }, status: "reading", startedOn: today() },
          { user: { name: "Cleo" }, status: "read", endedOn: "2024-08-10" },
        ],
      },
    );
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

  it("drops the review when the reading is reopened or taken up again", async () => {
    const { addBook, setStatus, finish, call, state } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    await finish(book, "2026-03-01");
    await review(call, book, { rating: 4, note: "Good" });
    await reopen(call, book, "reading");
    expect((await state(book)).current).toMatchObject({
      status: "reading",
      rating: null,
      note: null,
    });

    const other = await addBook({ title: "Momo", copy: {} });
    await setStatus(other, "abandoned");
    await review(call, other, { rating: 1, note: "Dull" });
    await setStatus(other, "reading");
    expect((await state(other)).current).toMatchObject({
      status: "reading",
      rating: null,
      note: null,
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

describe("automatic progress", () => {
  async function readingDune() {
    const app = await setup();
    const book = await app.addBook({
      title: "Dune",
      pageCount: 600,
      copy: {},
    });
    const readingId: string = (await app.setStatus(book, "reading")).body
      .current.id;
    const auto = (body: {
      id?: string;
      date: string;
      page: number;
      readingId?: string;
    }) =>
      app.call(`/reading/books/${book}/progress`, "POST", {
        ...body,
        automatic: true,
      });
    const pages = () =>
      app.db
        .select({ date: readingProgress.date, page: readingProgress.page })
        .from(readingProgress)
        .orderBy(readingProgress.date, readingProgress.page)
        .all()
        .map(({ date, page }) => `${date}:${page}`);
    return { ...app, book, readingId, auto, pages };
  }

  it("raises the day's entry when its id is sent again and never lowers it", async () => {
    const { auto, pages } = await readingDune();
    const id = crypto.randomUUID();
    for (const page of [120, 150, 140]) {
      expect((await auto({ id, date: "2026-11-20", page })).status).toBe(200);
    }
    expect(pages()).toEqual(["2026-11-20:150"]);
  });

  it("changes nothing unless the page is above every page of the read-through", async () => {
    const { auto, progress, state, book, pages } = await readingDune();
    await progress(book, "2026-11-01", 200);
    const id = crypto.randomUUID();
    expect((await auto({ id, date: "2026-11-20", page: 200 })).status).toBe(
      200,
    );
    expect(pages()).toEqual(["2026-11-01:200"]);
    await auto({ id, date: "2026-11-20", page: 201 });
    await progress(book, "2026-11-20", 300);
    await auto({ id, date: "2026-11-20", page: 250 });
    expect(pages()).toEqual([
      "2026-11-01:200",
      "2026-11-20:201",
      "2026-11-20:300",
    ]);
    expect((await state(book)).current?.page).toBe(300);
  });

  it("changes nothing when an entry of the read-through is dated later", async () => {
    const { auto, progress, book, pages } = await readingDune();
    await progress(book, "2026-11-21", 100);
    await auto({ id: crypto.randomUUID(), date: "2026-11-20", page: 150 });
    await auto({ id: crypto.randomUUID(), date: "2026-11-21", page: 150 });
    expect(pages()).toEqual(["2026-11-21:100", "2026-11-21:150"]);
  });

  it("accepts an automatic entry for a book without a page count", async () => {
    const { addBook, setStatus, call, pages } = await readingDune();
    const book = await addBook({ title: "Momo", copy: {} });
    await setStatus(book, "reading");
    const res = await call(`/reading/books/${book}/progress`, "POST", {
      date: "2026-11-20",
      page: 40,
      automatic: true,
    });
    expect(res.status).toBe(200);
    expect(pages()).toEqual(["2026-11-20:40"]);
  });

  it("saves the page count sent with an automatic entry, never overwriting one", async () => {
    const { addBook, setStatus, call, book } = await readingDune();
    const loose = await addBook({ title: "No pages", copy: {} });
    await setStatus(loose, "reading");
    const send = (bookId: string, page: number) =>
      call(`/reading/books/${bookId}/progress`, "POST", {
        date: "2026-11-20",
        page,
        pageCount: 44,
        automatic: true,
      });
    const pageCountOf = async (bookId: string) =>
      (await call(`/books/${bookId}`)).body.pageCount;

    expect((await send(loose, 12)).status).toBe(200);
    expect(await pageCountOf(loose)).toBe(44);
    expect((await send(book, 550)).status).toBe(200);
    expect(await pageCountOf(book)).toBe(600);
  });

  it("keeps a repeated id a replay without automatic", async () => {
    const { call, book, pages } = await readingDune();
    const id = crypto.randomUUID();
    for (const page of [120, 150]) {
      await call(`/reading/books/${book}/progress`, "POST", {
        id,
        date: "2026-11-20",
        page,
      });
    }
    expect(pages()).toEqual(["2026-11-20:120"]);
  });

  it("refuses an automatic entry where it refuses any other", async () => {
    const { auto, clear, addMember, book, readingId } = await readingDune();
    expect((await auto({ date: "2026-11-20", page: 601 })).status).toBe(400);

    const ben = await addMember("Ben", "ben@example.com");
    await ben.setStatus(book, "reading");
    const bens = crypto.randomUUID();
    await ben.call(`/reading/books/${book}/progress`, "POST", {
      id: bens,
      date: "2026-11-20",
      page: 5,
    });
    const taken = await auto({ id: bens, date: "2026-11-20", page: 50 });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe("id_taken");

    await clear(book);
    const gone = await auto({
      id: crypto.randomUUID(),
      date: "2026-11-20",
      page: 10,
      readingId,
    });
    expect(gone.status).toBe(409);
    expect(gone.body.error.code).toBe("reading_changed");
  });
});

describe("edge cases", () => {
  it("paginates abandoned reads including rows where endedOn is null", async () => {
    const { addBook, setStatus, call, db } = await setup();
    const b1 = await addBook({ title: "Dated 1", copy: {} });
    const b2 = await addBook({ title: "Dated 2", copy: {} });
    const b3 = await addBook({ title: "Undated 1", copy: {} });
    const b4 = await addBook({ title: "Undated 2", copy: {} });
    await setStatus(b1, "abandoned", "2026-11-10");
    await setStatus(b2, "abandoned", "2026-11-15");
    await setStatus(b3, "abandoned", "2026-11-01");
    await setStatus(b4, "abandoned", "2026-11-02");
    db.update(reading)
      .set({ endedOn: null })
      .where(eq(reading.bookId, b3))
      .run();
    db.update(reading)
      .set({ endedOn: null })
      .where(eq(reading.bookId, b4))
      .run();

    const collected: string[] = [];
    let cursor: string | null = null;
    do {
      const url = cursor
        ? `/reading/abandoned?limit=1&cursor=${encodeURIComponent(cursor)}`
        : "/reading/abandoned?limit=1";
      const page = await call(url);
      expect(page.status).toBe(200);
      for (const item of page.body.items as { book: { id: string } }[]) {
        collected.push(item.book.id);
      }
      cursor = page.body.nextCursor as string | null;
    } while (cursor);

    expect(collected).toHaveLength(4);
    expect(collected.slice(0, 2)).toEqual([b2, b1]);
    expect(new Set(collected.slice(2))).toEqual(new Set([b3, b4]));
  });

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

  it("matches zero-padded years below 1000 in listFinished", async () => {
    const { addBook, finish, call } = await setup();
    const book = await addBook({ title: "Ancient", copy: {} });
    await finish(book, "0026-05-01");

    const res = await call("/reading/finished?year=26");
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].book.id).toBe(book);
  });
});

describe("household activity", () => {
  it("lists started, finished, abandoned and added events across members newest first", async () => {
    const clock = testClock(Date.UTC(2026, 2, 1, 14, 30));
    const app = createTestApp({}, { clock });
    const adminToken = await app.setupAdmin();
    const as = (token: string) => ({
      call: async (path: string, method = "GET", body?: unknown) => {
        const res = await app.request(`/api/v1${path}`, {
          method,
          token,
          body,
        });
        return { status: res.status, body: await res.json() };
      },
    });
    const admin = as(adminToken);
    await admin.call("/users", "POST", {
      name: "Ben",
      email: "ben@example.com",
      password: "password123",
    });
    const ben = as(
      (await app.signIn("ben@example.com", "password123")).token ?? "",
    );

    // Mara adds Dune on 2026-03-01 (from clock)
    const duneRes = await admin.call("/books", "POST", {
      title: "Dune",
      authors: ["Frank Herbert"],
      copy: {},
    });
    const duneId = duneRes.body.id as string;

    // Ben adds The Hobbit on 2026-03-01
    const hobbitRes = await ben.call("/books", "POST", {
      title: "The Hobbit",
      authors: ["J.R.R. Tolkien"],
      copy: {},
    });
    const hobbitId = hobbitRes.body.id as string;

    // Book without createdBy is not emitted as an added event
    const orphanId = bareBook(app.db, { title: "Orphan" });
    app.db
      .update(book)
      .set({ createdBy: null })
      .where(eq(book.id, orphanId))
      .run();

    // The readers log days after the books were added
    clock.set(Date.UTC(2026, 2, 5, 14, 30));

    // Ben starts and finishes Dune on 2026-03-03 and leaves a review
    await ben.call(`/reading/books/${duneId}`, "PUT", {
      status: "reading",
      date: "2026-03-03",
    });
    await ben.call(`/reading/books/${duneId}/finish`, "POST", {
      date: "2026-03-03",
    });
    await ben.call(`/reading/books/${duneId}/review`, "PUT", {
      rating: 5,
      note: "Unforgettable desert epic.",
    });

    // Mara starts The Hobbit on 2026-03-02 and abandons it on 2026-03-04
    await admin.call(`/reading/books/${hobbitId}`, "PUT", {
      status: "reading",
      date: "2026-03-02",
    });
    await admin.call(`/reading/books/${hobbitId}`, "PUT", {
      status: "abandoned",
      date: "2026-03-04",
    });

    // Undated finish is excluded
    await ben.call(`/reading/books/${orphanId}/finish`, "POST", { date: null });

    const res = await admin.call("/reading/household/activity");
    expect(res.status).toBe(200);
    const items = res.body.items as Array<{
      kind: string;
      day: string;
      at: number | null;
      own: boolean;
      rating: number | null;
      note: string | null;
      bookCount: number;
      books: Array<{ id: string; title: string }>;
      user: { name: string };
      book: { id: string; title: string; authors: string[] };
    }>;

    expect(res.body.total).toBe(6);
    expect(
      items.map((e) => [e.day, e.kind, e.user.name, e.book.title, e.own]),
    ).toEqual([
      ["2026-03-04", "abandoned", "Admin", "The Hobbit", true],
      ["2026-03-03", "finished", "Ben", "Dune", false],
      ["2026-03-03", "started", "Ben", "Dune", false],
      ["2026-03-02", "started", "Admin", "The Hobbit", true],
      ...items
        .slice(4)
        .map((e) => [e.day, e.kind, e.user.name, e.book.title, e.own]),
    ]);
    // Rating and note appear on finished, not on started
    expect(items[1]).toMatchObject({
      kind: "finished",
      rating: 5,
      note: "Unforgettable desert epic.",
    });
    expect(items[2]).toMatchObject({
      kind: "started",
      rating: null,
      note: null,
    });

    const addedEvents = items.filter((e) => e.kind === "added");
    expect(addedEvents).toHaveLength(2);
    expect(
      addedEvents.every((e) => e.at === Date.UTC(2026, 2, 1, 14, 30)),
    ).toBe(true);
    expect(addedEvents.map((e) => e.user.name).sort()).toEqual([
      "Admin",
      "Ben",
    ]);

    // From Ben's perspective, own flags flip
    const benRes = await ben.call("/reading/household/activity");
    expect(benRes.status).toBe(200);
    const benFirst = benRes.body.items[0];
    expect(benFirst.own).toBe(false);
    expect(benRes.body.items[1].own).toBe(true);
  });

  it("paginates stably across event kinds with a cursor", async () => {
    const app = createTestApp(
      {},
      { clock: { now: () => Date.UTC(2026, 4, 10, 12, 0) } },
    );
    const adminToken = await app.setupAdmin();
    const call = async (path: string, method = "GET", body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, {
        method,
        token: adminToken,
        body,
      });
      return { status: res.status, body: await res.json() };
    };

    const b1 = (await call("/books", "POST", { title: "Book 1", copy: {} }))
      .body.id as string;
    const b2 = (await call("/books", "POST", { title: "Book 2", copy: {} }))
      .body.id as string;
    await call(`/reading/books/${b1}`, "PUT", {
      status: "reading",
      date: "2026-05-10",
    });
    await call(`/reading/books/${b1}/finish`, "POST", { date: "2026-05-10" });
    await call(`/reading/books/${b2}`, "PUT", {
      status: "reading",
      date: "2026-05-10",
    });
    await call(`/reading/books/${b2}`, "PUT", {
      status: "abandoned",
      date: "2026-05-10",
    });

    const full = await call("/reading/household/activity?limit=50");
    expect(full.status).toBe(200);
    // 2 books added by the same user on the same day group into 1 added event
    expect(full.body.total).toBe(5);
    const added = full.body.items.find(
      (e: { kind: string }) => e.kind === "added",
    );
    expect(added.bookCount).toBe(2);
    expect(added.books).toHaveLength(2);

    const collected: Array<{ id: string; kind: string }> = [];
    let cursor: string | null = null;
    do {
      const qs = cursor ? `?limit=2&cursor=${cursor}` : "?limit=2";
      const page = await call(`/reading/household/activity${qs}`);
      expect(page.status).toBe(200);
      expect(page.body.total).toBe(5);
      collected.push(...page.body.items);
      cursor = page.body.nextCursor;
    } while (cursor);

    expect(collected.map((e) => `${e.kind}:${e.id}`)).toEqual(
      full.body.items.map(
        (e: { id: string; kind: string }) => `${e.kind}:${e.id}`,
      ),
    );

    const bad = await call("/reading/household/activity?cursor=not-valid");
    expect(bad.status).toBe(400);
  });

  it("groups added books by the day in the client's time zone", async () => {
    const clock = testClock(Date.UTC(2026, 0, 10, 0, 30));
    const app = createTestApp({}, { clock });
    const token = await app.setupAdmin();
    const call = async (path: string, body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, {
        method: body ? "POST" : "GET",
        token,
        body,
      });
      return { status: res.status, body: await res.json() };
    };
    // 23:30 on 9 January in the Azores (UTC-1 in winter).
    await call("/books", { title: "Late", copy: {} });
    // 01:30 on 10 January there.
    clock.set(Date.UTC(2026, 0, 10, 2, 30));
    await call("/books", { title: "Early", copy: {} });
    // 00:30 on 10 July there, in summer time (UTC+0): a fixed winter
    // offset would put it on 9 July.
    clock.set(Date.UTC(2026, 6, 10, 0, 30));
    await call("/books", { title: "Summer", copy: {} });

    const added = (query: string) =>
      call(`/reading/household/activity${query}`).then(({ body }) =>
        (
          body.items as Array<{
            id: string;
            day: string;
            books: { title: string }[];
          }>
        ).map((e) => [e.day, e.books.map((b) => b.title)]),
      );

    expect(await added("")).toEqual([
      ["2026-07-10", ["Summer"]],
      ["2026-01-10", ["Early", "Late"]],
    ]);
    expect(await added("?timeZone=Atlantic/Azores")).toEqual([
      ["2026-07-10", ["Summer"]],
      ["2026-01-10", ["Early"]],
      ["2026-01-09", ["Late"]],
    ]);

    const paged = await call(
      "/reading/household/activity?timeZone=Atlantic/Azores&limit=2",
    );
    expect(paged.body.total).toBe(3);
    const rest = await call(
      `/reading/household/activity?timeZone=Atlantic/Azores&limit=2&cursor=${paged.body.nextCursor}`,
    );
    expect(rest.body.items.map((e: { day: string }) => e.day)).toEqual([
      "2026-01-09",
    ]);

    const unknown = await call(
      "/reading/household/activity?timeZone=Mars/Base",
    );
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe("validation_failed");
  });

  it("runs the same number of statements however many added events a page holds", async () => {
    const clock = testClock(Date.UTC(2026, 0, 1, 12));
    const app = createTestApp({}, { clock });
    const token = await app.setupAdmin();
    const prepare = vi.spyOn(app.db.$client, "prepare");
    const statements = async (days: number, limit: number) => {
      for (let day = 0; day < days; day += 1) {
        clock.set(Date.UTC(2026, 0, 1 + day, 12));
        for (const n of [1, 2]) {
          await app.request("/api/v1/books", {
            method: "POST",
            token,
            body: { title: `Book ${day}-${n}`, copy: {} },
          });
        }
      }
      prepare.mockClear();
      const res = await app.request(
        `/api/v1/reading/household/activity?limit=${limit}&timeZone=Atlantic/Azores`,
        { token },
      );
      const body = await res.json();
      expect(body.items).toHaveLength(Math.min(days, limit));
      expect(body.total).toBe(days);
      expect(body.items[0].books).toHaveLength(2);
      return prepare.mock.calls.length;
    };
    const few = await statements(2, 50);
    const many = await statements(30, 50);
    expect(many).toBe(few);
  });

  it("lists other household members' currently reading books", async () => {
    const { addBook, addMember, setStatus, call } = await setup();
    const ben = await addMember("Ben", "ben@example.com");
    const theo = await addMember("Theo", "theo@example.com");

    const dune = await addBook({ title: "Dune", copy: {} });
    const hobbit = await addBook({ title: "The Hobbit", copy: {} });
    const sapiens = await addBook({ title: "Sapiens", copy: {} });

    await setStatus(dune, "reading", "2026-03-01");
    await ben.setStatus(hobbit, "reading", "2026-03-02");
    await theo.setStatus(sapiens, "reading", "2026-03-03");
    await ben.setStatus(dune, "want", "2026-03-01");

    const res = await call("/reading/household/current");
    expect(res.status).toBe(200);
    expect(
      res.body.items.map(
        (item: { user: { name: string }; book: { title: string } }) => [
          item.user.name,
          item.book.title,
        ],
      ),
    ).toEqual([
      ["Theo", "Sapiens"],
      ["Ben", "The Hobbit"],
    ]);
  });
});
