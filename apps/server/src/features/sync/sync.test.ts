import { gunzipSync } from "node:zlib";
import { getTableColumns, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it, vi } from "vitest";
import * as schema from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { buildPdf } from "../../test/epub.ts";
import { formats, neverExported, pull as pullTables } from "./service.ts";

type SyncTable = { hash: string; columns?: string[]; rows?: unknown[][] };
type Pull = { format: number; tables: Record<string, SyncTable> };
type Book = { id: string; copies: { id: string }[] };

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
    };
  };
  const addBook = async (input: object) => {
    const res = await call("/books", "POST", input);
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body as Book;
  };
  const addFile = async (bookId: string) => {
    const upload = await app.upload(token, [
      { name: "book.pdf", bytes: buildPdf() },
    ]);
    const res = await call(`/books/${bookId}/files`, "POST", { upload });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  };
  const pull = async (have?: Record<string, string>, format = 3) => {
    const res = await call("/sync/pull", "POST", { format, have });
    expect(res.status).toBe(200);
    return res.body as Pull;
  };
  return { ...app, token, call, addBook, addFile, pull };
}

const hashes = (pulled: Pull) =>
  Object.fromEntries(
    Object.entries(pulled.tables).map(([name, { hash }]) => [name, hash]),
  );

/** The tables that came with their content. */
const sent = (pulled: Pull) =>
  Object.keys(pulled.tables).filter((name) => pulled.tables[name]?.rows);

/** A table's rows as objects, for readable expectations. */
const records = (table: SyncTable | undefined) =>
  (table?.rows ?? []).map((row) =>
    Object.fromEntries(
      (table?.columns ?? []).map((column, i) => [column, row[i]]),
    ),
  );

const dune = {
  title: "Dune",
  authors: ["Frank Herbert", "Brian Herbert"],
  isbns: ["9780441013593"],
};

describe("sync", () => {
  it("sends every table once and nothing while nothing changed", async () => {
    const { call, addBook, addFile, pull } = await setup();
    const shelf = (await call("/locations", "POST", { name: "Shelf A" })).body;
    const book = await addBook({
      ...dune,
      copy: { locationId: shelf.id, format: "paperback" },
    });
    await addFile(book.id);
    await call("/loans/lent", "POST", {
      copyId: book.copies[0]?.id,
      contact: { name: "Lena" },
      startedOn: "2026-11-01",
    });
    await call(`/reading/books/${book.id}`, "PUT", {
      status: "reading",
      date: "2026-11-01",
    });
    await call(`/reading/books/${book.id}/progress`, "POST", {
      date: "2026-11-02",
      page: 50,
    });

    const first = await pull();
    expect(first.format).toBe(3);
    expect(Object.keys(first.tables)).toEqual(Object.keys(formats[3] ?? {}));
    for (const [name, table] of Object.entries(first.tables)) {
      expect(table.hash, name).toMatch(/^[0-9a-f]{64}$/);
      if (name !== "audioTrack" && name !== "audioChapter") {
        expect(table.rows?.length, name).toBeGreaterThan(0);
      }
    }
    expect(records(first.tables.book)).toEqual([
      expect.objectContaining({
        id: book.id,
        title: "Dune",
        authors: ["Frank Herbert", "Brian Herbert"],
        sortAs: "Herbert, Frank",
        sources: [],
      }),
    ]);
    expect(first.tables.bookIdentifier?.columns).toEqual([
      "id",
      "bookId",
      "isbn13",
    ]);
    expect(first.tables.member?.columns).toEqual(["id", "name"]);
    expect(records(first.tables.member)).toEqual([
      { id: expect.any(String), name: "Admin" },
    ]);
    expect(first.tables.book?.columns).not.toContain("updatedAt");
    expect(first.tables.bookFile?.columns).toContain("sha256");
    expect(first.tables.bookFile?.columns).not.toContain("uploadSha256");

    const again = await pull(hashes(first));
    expect(Object.values(again.tables)).toEqual(
      Object.values(first.tables).map(({ hash }) => ({ hash })),
    );
  });

  it("changes only loan and contact when a copy is lent to someone new", async () => {
    const { call, addBook, pull } = await setup();
    const book = await addBook({ ...dune, copy: {} });
    const before = await pull();

    const lent = await call("/loans/lent", "POST", {
      copyId: book.copies[0]?.id,
      contact: { name: "Lena" },
      startedOn: "2026-11-01",
    });

    const after = await pull(hashes(before));
    expect(sent(after)).toEqual(["contact", "loan"]);
    expect(records(after.tables.loan)).toEqual([
      {
        id: lent.body.id,
        direction: "lent",
        bookId: book.id,
        copyId: book.copies[0]?.id,
        contactId: lent.body.contact.id,
        startedOn: "2026-11-01",
        endedOn: null,
        note: null,
      },
    ]);
  });

  it("drops a book and its identifiers once its last copy is removed", async () => {
    const { call, addBook, pull } = await setup();
    const book = await addBook({ ...dune, copy: {} });
    const momo = await addBook({
      title: "Momo",
      isbns: ["9783522202107"],
      copy: {},
    });
    const before = await pull();

    const removed = await call(
      `/books/${book.id}/copies/${book.copies[0]?.id}`,
      "DELETE",
    );
    expect(removed.body).toEqual({ bookKept: false, bookInLibrary: false });

    const after = await pull(hashes(before));
    expect(sent(after)).toEqual(["book", "bookIdentifier", "copy"]);
    expect(records(after.tables.book).map((b) => b.id)).toEqual([momo.id]);
    expect(records(after.tables.bookIdentifier)).toEqual([
      expect.objectContaining({ bookId: momo.id, isbn13: "9783522202107" }),
    ]);
    expect(records(after.tables.copy).map((c) => c.bookId)).toEqual([momo.id]);
  });

  it("drops a reading's progress when the status is cleared", async () => {
    const { call, addBook, pull } = await setup();
    const book = await addBook({ ...dune, copy: {} });
    await call(`/reading/books/${book.id}`, "PUT", {
      status: "reading",
      date: "2026-11-01",
    });
    await call(`/reading/books/${book.id}/progress`, "POST", {
      date: "2026-11-02",
      page: 50,
    });
    const before = await pull();
    expect(before.tables.readingProgress?.rows).toHaveLength(1);

    await call(`/reading/books/${book.id}`, "DELETE");

    const after = await pull(hashes(before));
    expect(sent(after)).toEqual(["reading", "readingProgress"]);
    expect(after.tables.reading?.rows).toEqual([]);
    expect(after.tables.readingProgress?.rows).toEqual([]);
  });

  it("never sends email addresses, password hashes or session tokens", async () => {
    const { db, call, addBook, signIn, token } = await setup();
    await call("/users", "POST", {
      name: "Ben",
      email: "ben@example.com",
      password: "password123",
    });
    await signIn("ben@example.com", "password123");
    await addBook({ ...dune, copy: {} });

    const res = await call("/sync/pull", "POST", { format: 3 });
    const body = JSON.stringify(res.body);
    expect(records(res.body.tables.member)).toHaveLength(2);

    const emails = db.select({ value: schema.user.email }).from(schema.user);
    const passwords = db
      .select({ value: schema.account.password })
      .from(schema.account);
    const tokens = db
      .select({ value: schema.session.token })
      .from(schema.session);
    const secrets = [...emails.all(), ...passwords.all(), ...tokens.all()].map(
      ({ value }) => value ?? "",
    );
    expect(secrets).toHaveLength(6);
    for (const secret of [...secrets, token]) {
      expect(secret).not.toBe("");
      expect(body).not.toContain(secret);
    }
  });

  it("has decided for every table and column whether phones get it", () => {
    const syncTables = Object.values(formats).flatMap(Object.values);
    const undecided: string[] = [];
    const contradictory: string[] = [];
    for (const [name, table] of Object.entries(schema)) {
      if (!is(table, SQLiteTable)) continue;
      const columns = Object.keys(getTableColumns(table));
      const sentColumns = syncTables
        .filter((t) => t.source === table)
        .flatMap((t) => t.columns);
      const hiddenColumns = neverExported
        .filter((t) => t.source === table)
        .flatMap((t) => (t.columns === "all" ? columns : t.columns));
      for (const column of columns) {
        const isSent = sentColumns.includes(column);
        const isHidden = hiddenColumns.includes(column);
        if (!isSent && !isHidden) undecided.push(`${name}.${column}`);
        if (isSent && isHidden) contradictory.push(`${name}.${column}`);
      }
    }
    expect(undecided).toEqual([]);
    expect(contradictory).toEqual([]);
  });

  describe("with a time entry", () => {
    async function listened() {
      const app = await setup();
      const book = await app.addBook({
        title: "Heard",
        duration: 36_000_000,
        copy: {},
      });
      const user = app.db.select().from(schema.user).get();
      const read = app.db
        .insert(schema.reading)
        .values({ userId: user?.id ?? "", bookId: book.id, status: "reading" })
        .returning()
        .get();
      app.db
        .insert(schema.readingProgress)
        .values([
          { readingId: read.id, date: "2026-03-01", page: 10 },
          { readingId: read.id, date: "2026-03-02", time: 3_600_000 },
        ])
        .run();
      return app;
    }

    it("format 3 carries durations and time entries", async () => {
      const { pull } = await listened();
      const { tables } = await pull();
      expect(tables.readingProgress?.columns).toContain("time");
      expect(tables.readingProgress?.rows).toHaveLength(2);
      expect(tables.book?.columns).toContain("duration");
    });
  });

  describe("with an audiobook", () => {
    async function heard() {
      const app = await setup();
      const book = await app.addBook({
        title: "Heard",
        authors: [],
        wantToRead: true,
      });
      await app.addFile(book.id);
      const file = app.db
        .insert(schema.bookFile)
        .values({
          bookId: book.id,
          format: "audio",
          path: "Author/Heard",
          size: 10,
          sha256: "folder",
          uploadSha256: "folder",
        })
        .returning()
        .get();
      app.db
        .insert(schema.audioTrack)
        .values({
          fileId: file.id,
          position: 0,
          path: "a.mp3",
          size: 10,
          duration: 2000,
          sha256: "track",
          title: "One",
        })
        .run();
      app.db
        .insert(schema.audioChapter)
        .values({ fileId: file.id, position: 0, title: "One", start: 0 })
        .run();
      return { ...app, file };
    }

    it("format 3 carries the file, its tracks and chapters, with content hashes", async () => {
      const { pull, file } = await heard();
      const { tables } = await pull();
      expect(
        records(tables.bookFile)
          .map((f) => f.format)
          .sort(),
      ).toEqual(["audio", "pdf"]);
      expect(records(tables.bookFile)).toContainEqual(
        expect.objectContaining({ id: file.id, sha256: "folder" }),
      );
      expect(tables.audioTrack?.columns).toEqual([
        "id",
        "fileId",
        "position",
        "path",
        "size",
        "duration",
        "sha256",
        "title",
      ]);
      expect(tables.audioChapter?.columns).toEqual([
        "id",
        "fileId",
        "position",
        "title",
        "start",
      ]);
      expect(records(tables.audioTrack)).toMatchObject([
        { fileId: file.id, title: "One", duration: 2000, sha256: "track" },
      ]);
      expect(records(tables.audioChapter)).toMatchObject([
        { fileId: file.id, title: "One", start: 0 },
      ]);
    });

    it("keeps uploadSha256 hidden from every format", () => {
      const hiddenFile = neverExported
        .filter((t) => t.source === schema.bookFile)
        .flatMap((t) => t.columns);
      expect(hiddenFile).toEqual(["uploadSha256"]);
    });
  });

  describe("with a review", () => {
    async function reviewed() {
      const app = await setup();
      const book = await app.addBook({ title: "Dune", copy: {} });
      await app.call(`/reading/books/${book.id}/finish`, "POST", {
        date: "2026-03-01",
      });
      await app.call(`/reading/books/${book.id}/review`, "PUT", {
        rating: 4,
        note: "Sand",
      });
      return app;
    }

    it("format 4 carries the rating and the note", async () => {
      const { pull } = await reviewed();
      const { tables } = await pull(undefined, 4);
      expect(tables.reading?.columns).toEqual([
        "id",
        "userId",
        "bookId",
        "status",
        "startedOn",
        "endedOn",
        "rating",
        "note",
        "createdAt",
      ]);
      expect(records(tables.reading)).toMatchObject([
        { status: "read", rating: 4, note: "Sand" },
      ]);
    });

    it("format 3 stays as it was, without them", async () => {
      const { pull } = await reviewed();
      const { tables } = await pull();
      expect(tables.reading?.columns).toEqual([
        "id",
        "userId",
        "bookId",
        "status",
        "startedOn",
        "endedOn",
        "createdAt",
      ]);
    });

    it("format 4 has the tables of format 3", () => {
      expect(Object.keys(formats[4] ?? {})).toEqual(
        Object.keys(formats[3] ?? {}),
      );
    });
  });

  describe("with a series", () => {
    async function inSeries() {
      const app = await setup();
      const s = (await app.call("/series", "POST", { name: "Dune" })).body;
      const book = await app.addBook({
        title: "Dune",
        seriesId: s.id,
        seriesPosition: 1.5,
        copy: {},
      });
      return { ...app, series: s, book };
    }

    it("format 5 carries the series table and the book's series columns", async () => {
      const { pull, series, book } = await inSeries();
      const { tables } = await pull(undefined, 5);
      expect(tables.series?.columns).toEqual([
        "id",
        "name",
        "foldedName",
        "createdAt",
      ]);
      expect(records(tables.series)).toEqual([
        {
          id: series.id,
          name: "Dune",
          foldedName: "dune",
          createdAt: series.createdAt,
        },
      ]);
      expect(tables.book?.columns).toEqual(
        expect.arrayContaining(["seriesId", "seriesPosition"]),
      );
      expect(records(tables.book)).toMatchObject([
        { id: book.id, seriesId: series.id, seriesPosition: 1.5 },
      ]);
    });

    it("formats 3 and 4 stay as they were, without series", async () => {
      const { pull } = await inSeries();
      for (const format of [3, 4]) {
        const { tables } = await pull(undefined, format);
        expect(tables.series).toBeUndefined();
        expect(tables.book?.columns).not.toContain("seriesId");
        expect(tables.book?.columns).not.toContain("seriesPosition");
      }
    });
  });

  describe("format 6", () => {
    it("sends yearly reading goals and leaves earlier formats without them", async () => {
      const { call, pull } = await setup();
      const res = await call("/statistics/goals/2027", "PUT", {
        books: 24,
        pages: 8000,
      });
      expect(res.status).toBe(200);

      const { format, tables } = await pull(undefined, 6);
      expect(format).toBe(6);
      expect(tables.readingGoal?.columns).toEqual([
        "id",
        "userId",
        "year",
        "books",
        "pages",
      ]);
      expect(records(tables.readingGoal)).toMatchObject([
        { year: 2027, books: 24, pages: 8000 },
      ]);

      for (const older of [3, 4, 5]) {
        const pulled = await pull(undefined, older);
        expect(pulled.tables.readingGoal).toBeUndefined();
      }
    });
  });

  describe("format 7", () => {
    it("sends the loan's due day and leaves earlier formats without it", async () => {
      const { call, pull, addBook } = await setup();
      const book = await addBook({ title: "Dune", copy: {} });
      await call("/loans/lent", "POST", {
        copyId: book.copies[0]?.id,
        contact: { name: "Lena" },
        startedOn: "2026-10-02",
        dueOn: "2026-10-31",
      });

      const { format, tables } = await pull(undefined, 7);
      expect(format).toBe(7);
      expect(records(tables.loan)).toMatchObject([{ dueOn: "2026-10-31" }]);

      for (const older of [3, 4, 5, 6]) {
        const pulled = await pull(undefined, older);
        expect(pulled.tables.loan?.columns).not.toContain("dueOn");
      }
    });
  });

  it("sends the tables of format 7 as format 8", async () => {
    const { addBook, pull } = await setup();
    await addBook({ ...dune, copy: {} });
    const before = await pull(undefined, 7);
    expect(await pull(undefined, 8)).toEqual({ ...before, format: 8 });
  });

  it("sends the narrators from format 9 on", async () => {
    const { addBook, pull } = await setup();
    await addBook({ ...dune, narrators: ["Nora Narrator"], copy: {} });

    const { tables } = await pull(undefined, 9);
    expect(records(tables.book)).toMatchObject([
      { narrators: ["Nora Narrator"] },
    ]);
    for (const older of [3, 4, 5, 6, 7, 8]) {
      const pulled = await pull(undefined, older);
      expect(pulled.tables.book?.columns).not.toContain("narrators");
    }
  });

  it("sends how a book was read from format 10 on", async () => {
    const { call, addBook, pull } = await setup();
    const book = await addBook({ ...dune, copy: {} });
    await call(`/reading/books/${book.id}`, "PUT", {
      status: "reading",
      date: "2026-11-01",
    });
    await call(`/reading/books/${book.id}/progress`, "POST", {
      date: "2026-11-02",
      page: 50,
    });

    const { tables } = await pull(undefined, 10);
    expect(records(tables.reading)).toMatchObject([{ format: null }]);
    expect(records(tables.readingProgress)).toMatchObject([
      { automatic: false },
    ]);
    for (const older of [3, 4, 5, 6, 7, 8, 9]) {
      const pulled = await pull(undefined, older);
      expect(pulled.tables.reading?.columns).not.toContain("format");
      expect(pulled.tables.readingProgress?.columns).not.toContain("automatic");
    }
  });

  it("sends a cover's tone from format 11 on, and nothing new to older apps", async () => {
    const { db, addBook, pull } = await setup();
    await addBook({ ...dune, copy: {} });
    db.update(schema.book).set({ coverPath: "a.jpg" }).run();
    const known = async (format: number) =>
      hashes(await pull(undefined, format));
    const before = Object.fromEntries(
      await Promise.all(
        Object.keys(formats).map(async (format) => [
          format,
          await known(Number(format)),
        ]),
      ),
    );

    db.update(schema.book).set({ coverTone: "#d4321f" }).run();
    const { tables } = await pull(undefined, 11);
    expect(records(tables.book)).toMatchObject([{ coverTone: "#d4321f" }]);
    expect(sent(await pull(before[11], 11))).toEqual(["book"]);
    for (const older of [3, 4, 5, 6, 7, 8, 9, 10]) {
      expect(sent(await pull(before[older], older)), `${older}`).toEqual([]);
    }
  });

  describe("with wanted books in an order of their own", () => {
    async function ordered() {
      const app = await setup();
      const person = async (name: string) => {
        const email = `${name.toLowerCase()}@example.com`;
        const password = "password123";
        const { body } = await app.call("/users", "POST", {
          name,
          email,
          password,
        });
        const { token } = await app.signIn(email, password);
        const call = async (path: string, method: string, body: unknown) => {
          const res = await app.request(`/api/v1${path}`, {
            method,
            token: token ?? "",
            body,
          });
          expect(res.status, path).toBe(200);
          return res.json();
        };
        return {
          id: body.id as string,
          call,
          pull: async (format: number, have?: Record<string, string>) =>
            (await call("/sync/pull", "POST", { format, have })) as Pull,
        };
      };
      const mara = await person("Mara");
      const ben = await person("Ben");
      const wanted = async (title: string, owned = false) => {
        const { id } = owned
          ? await app.addBook({ title, copy: {} })
          : await app.addBook({ title, wantToRead: true });
        for (const { call } of [mara, ben]) {
          await call(`/reading/books/${id}`, "PUT", {
            status: "want",
            date: "2026-12-31",
          });
        }
        return id;
      };
      const books = {
        ada: await wanted("Ada"),
        emma: await wanted("Emma"),
        momo: await wanted("Momo"),
        shelf: await wanted("On the shelf", true),
      };
      const wantOrders = (pulled: Pull, userId: string) =>
        new Map(
          records(pulled.tables.reading)
            .filter((row) => row.userId === userId)
            .map((row) => [row.bookId, row.wantOrder as number | null]),
        );
      return { ...app, mara, ben, books, wantOrders };
    }

    const place = (
      by: { call: (p: string, m: string, b: unknown) => Promise<unknown> },
      bookId: string,
      beside: object,
    ) => by.call(`/reading/books/${bookId}/want-place`, "PUT", beside);

    it("sends them from format 11 on, and nothing new to older apps", async () => {
      const { db, mara, books, wantOrders } = await ordered();
      const before: Record<string, Record<string, string>> = {};
      for (const format of Object.keys(formats)) {
        before[format] = hashes(await mara.pull(Number(format)));
      }
      const all = await mara.pull(11);
      expect([...wantOrders(all, mara.id).values()]).toEqual([
        null,
        null,
        null,
        null,
      ]);

      await place(mara, books.ada, { before: books.momo });

      const stored = db
        .select()
        .from(schema.reading)
        .all()
        .find((r) => r.userId === mara.id && r.bookId === books.ada);
      expect(stored?.wantOrder).toEqual(expect.any(Number));
      const pulled = await mara.pull(11, before[11]);
      expect(sent(pulled)).toEqual(["reading"]);
      expect(wantOrders(pulled, mara.id).get(books.ada)).toBe(
        stored?.wantOrder,
      );
      for (const older of [3, 4, 5, 6, 7, 8, 9, 10]) {
        expect(sent(await mara.pull(older, before[older])), `${older}`).toEqual(
          [],
        );
      }
    });

    it("tells the others only how the wishes follow each other", async () => {
      const { mara, ben, books, wantOrders } = await ordered();
      const known = hashes(await ben.pull(11));
      await place(mara, books.shelf, { after: books.ada });
      expect(sent(await ben.pull(11, known))).toEqual([]);

      await place(mara, books.ada, { before: books.momo });
      const pulled = await ben.pull(11, known);

      expect(sent(pulled)).toEqual(["reading"]);
      expect(wantOrders(pulled, mara.id)).toEqual(
        new Map([
          [books.ada, 3],
          [books.momo, 2],
          [books.emma, 1],
          [books.shelf, null],
        ]),
      );
      expect([...wantOrders(pulled, ben.id).values()]).toEqual([
        null,
        null,
        null,
        null,
      ]);
    });

    it("answers each person from their own hash while nothing changed", async () => {
      const { mara, ben, books } = await ordered();
      await place(mara, books.ada, { before: books.momo });
      const ofMara = await mara.pull(11);
      const ofBen = await ben.pull(11);
      expect(ofMara.tables.reading?.hash).not.toBe(ofBen.tables.reading?.hash);
      expect(ofMara.tables.book).toEqual(ofBen.tables.book);

      expect(sent(await mara.pull(11, hashes(ofMara)))).toEqual([]);
      expect(sent(await ben.pull(11, hashes(ofBen)))).toEqual([]);
      const swapped = await ben.pull(11, hashes(ofMara));
      expect(sent(swapped)).toEqual(["reading"]);
      expect(swapped.tables.reading).toEqual(ofBen.tables.reading);
    });
  });

  it("refuses formats 1, 2 and any other format it does not know", async () => {
    const { call } = await setup();
    for (const format of [1, 2, 12]) {
      const res = await call("/sync/pull", "POST", { format });
      expect(res.status, `format ${format}`).toBe(400);
      expect(res.body).toMatchObject({
        error: { code: "sync_format_unsupported" },
      });
    }
  });

  it("requires a signed-in user", async () => {
    const { request } = createTestApp();
    const res = await request("/api/v1/sync/pull", {
      method: "POST",
      body: { format: 3 },
    });
    expect(res.status).toBe(401);
  });

  it("gzips the pull, and only the pull, when the client accepts it", async () => {
    const { request, token, addBook } = await setup();
    await addBook({ ...dune, copy: {} });
    const pullWith = (headers: Record<string, string>) =>
      request("/api/v1/sync/pull", {
        method: "POST",
        token,
        headers,
        body: { format: 3 },
      });

    const plain = await pullWith({});
    expect(plain.headers.get("content-encoding")).toBeNull();
    const zipped = await pullWith({ "accept-encoding": "gzip" });
    expect(zipped.headers.get("content-encoding")).toBe("gzip");
    const decoded = gunzipSync(Buffer.from(await zipped.arrayBuffer()));
    expect(JSON.parse(decoded.toString())).toEqual(await plain.json());

    const other = await request("/api/v1/genres", {
      token,
      headers: { "accept-encoding": "gzip" },
    });
    expect(other.headers.get("content-encoding")).toBeNull();
  });

  it("caches unchanged pulls and invalidates immediately after a write", async () => {
    const { db, addBook, pull } = await setup();
    await addBook({ ...dune, copy: {} });

    const txSpy = vi.spyOn(db, "transaction");
    const first = await pull();
    expect(txSpy).toHaveBeenCalledTimes(1);

    // Unchanged pulls answer from the cached hashes without re-scanning the DB.
    const second = await pull(hashes(first));
    expect(txSpy).toHaveBeenCalledTimes(1);
    expect(sent(second)).toEqual([]);
    // Only the hashes are kept, so a phone that needs the rows has them read again.
    const fullAgain = await pull();
    expect(txSpy).toHaveBeenCalledTimes(2);
    expect(fullAgain).toEqual(first);

    // Any write immediately invalidates the cache.
    const momo = await addBook({ title: "Momo", copy: {} });
    txSpy.mockClear();
    const after = await pull(hashes(first));
    expect(txSpy).toHaveBeenCalledTimes(1);
    expect(sent(after)).toEqual(["book", "copy"]);
    expect(records(after.tables.book).map((b) => b.id)).toContain(momo.id);
  });

  it("reads only the tables a phone lacks while nothing changed", async () => {
    const { db, addBook } = await setup();
    await addBook({ ...dune, copy: {} });
    const first = pullTables(db, "anyone", 3);
    const known = Object.fromEntries(
      Object.entries(first.tables).map(([name, { hash }]) => [name, hash]),
    );

    const prepare = vi.spyOn(db.$client, "prepare");
    const tablesRead = () =>
      prepare.mock.calls.flatMap(
        ([sql]) => /\bfrom "(\w+)"/.exec(sql)?.[1] ?? [],
      );

    const upToDate = pullTables(db, "anyone", 3, known);
    expect(tablesRead()).toEqual([]);
    expect(upToDate.tables.book).toEqual({ hash: known.book });

    const { book: _, ...withoutBook } = known;
    const lacking = pullTables(db, "anyone", 3, withoutBook);
    expect(tablesRead()).toEqual(["book"]);
    expect(lacking.tables.book).toEqual(first.tables.book);
    expect(lacking.tables.copy).toEqual({ hash: known.copy });
  });
});
