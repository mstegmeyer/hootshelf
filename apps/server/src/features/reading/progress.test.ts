import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bookFile, readingProgress } from "../../db/schema.ts";
import { type State, setup } from "./test-setup.ts";

describe("reading status", () => {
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

  it("fills in the format when the last page finishes the book", async () => {
    const { addBook, setStatus, progress, call, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    const id = crypto.randomUUID();
    const log = (page: number) =>
      call(`/reading/books/${book}/progress`, "POST", {
        date: "2026-11-01",
        page,
        id,
        automatic: true,
      });
    await log(120);
    await progress(book, "2026-11-10", 600);
    expect((await state(book)).current?.format).toBe("print");
  });

  it("leaves the format open when the last of two forms' pages is typed", async () => {
    const { addBook, setStatus, progress, call, state, db } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    db.insert(bookFile)
      .values({
        bookId: book,
        format: "epub",
        path: "Dune.epub",
        size: 1,
        sha256: "dune",
        uploadSha256: "dune",
      })
      .run();
    await setStatus(book, "reading", "2026-11-01");
    await call(`/reading/books/${book}/progress`, "POST", {
      date: "2026-11-01",
      page: 120,
      automatic: true,
    });
    await progress(book, "2026-11-10", 600);
    expect((await state(book)).current).toMatchObject({
      status: "read",
      format: null,
    });
  });

  it("counts a typed entry that the app raised as logged by the app", async () => {
    const { addBook, setStatus, call, finish, state } = await setup();
    const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
    await setStatus(book, "reading", "2026-11-01");
    const entry = { date: "2026-11-01", id: crypto.randomUUID() };
    const log = (input: Record<string, unknown>) =>
      call(`/reading/books/${book}/progress`, "POST", { ...entry, ...input });
    await log({ page: 100 });
    await log({ page: 120, automatic: true });
    await finish(book, "2026-11-02");
    expect((await state(book)).current?.format).toBe("ebook");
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
    await progress(book, "2026-11-04", 600);
    expect((await state(book)).current).toMatchObject({
      status: "read",
      rating: 4,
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

  it.each(["abandoned", "want"] as const)(
    "adds late progress to a read-through that is %s by now",
    async (status) => {
      const { addBook, setStatus, call, state } = await setup();
      const book = await addBook({ title: "Dune", pageCount: 600, copy: {} });
      const readingId = (await setStatus(book, "reading", "2026-11-01")).body
        .current.id;
      await setStatus(book, status, "2026-11-10");
      const res = await call(`/reading/books/${book}/progress`, "POST", {
        date: "2026-11-10",
        page: 300,
        readingId,
      });
      expect(res.status).toBe(200);
      expect((await state(book)).current).toMatchObject({
        id: readingId,
        status,
        page: 300,
      });
    },
  );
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
