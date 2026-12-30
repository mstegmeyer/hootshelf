import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestApp } from "@hootshelf/server/test";
import { asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, test } from "vitest";
import { listContacts } from "./contacts.ts";
import { librarySummary } from "./library.ts";
import { listLoans } from "./loans.ts";
import { hasLoaded, pullRequest, syncFormat } from "./pull.ts";
import { setReadingStatus } from "./queue.ts";
import { waitingCount } from "./queue-list.ts";
import { reapplyWaiting } from "./queue-send.ts";
import { getMyReading } from "./reading.ts";
import {
  book,
  contact,
  download,
  emptyLocalDb,
  keptMigrations,
  keptTables,
  keptVersion,
  type LocalDb,
  meta,
  prepareLocalDb,
  queuedChange,
  readingPosition,
  readingProgress,
  series,
  setting,
  syncHash,
  toAdd,
} from "./schema.ts";
import { sync, syncState } from "./sync.ts";
import {
  localCopy,
  ok,
  pullInto,
  queueHousehold,
  signInAdmin,
  tablesOf,
} from "./test/fixture.ts";

async function pulledCopy() {
  const { admin } = await signInAdmin(createTestApp());
  await ok(
    admin.api.books.$post({ json: { title: "Dune", authors: [], copy: {} } }),
  );
  const db = localCopy();
  await pullInto(db, admin.api);
  return { db, api: admin.api };
}

describe("local schema", () => {
  test("keeps the copy when the app starts again", async () => {
    const { db } = await pulledCopy();
    prepareLocalDb(db);
    expect(librarySummary(db).books).toBe(1);
  });

  test("changes the copy in place when the tables changed, so it stays readable", async () => {
    const { db, api } = await pulledCopy();
    // The copy as an older app left it: no series table, no series column,
    // one index missing and one it no longer has.
    db.run(sql`drop table "series"`);
    db.run(sql`drop index "book_series_id_idx"`);
    db.run(sql`alter table "book" drop column "series_position"`);
    db.run(sql`create index "book_title_idx" on "book" ("title")`);
    db.update(meta)
      .set({ value: "tables of an older app" })
      .where(eq(meta.key, "schema"))
      .run();

    prepareLocalDb(db);
    expect(librarySummary(db).books).toBe(1);
    expect(db.select().from(book).get()).toMatchObject({
      title: "Dune",
      seriesPosition: null,
    });
    expect(db.select().from(series).all()).toEqual([]);
    expect(
      db
        .all<{ name: string }>(sql`pragma index_list("book")`)
        .map((i) => i.name)
        .sort(),
    ).toEqual([
      "book_genre_id_idx",
      "book_series_id_idx",
      "sqlite_autoindex_book_1",
    ]);
    expect(db.select().from(syncHash).all()).toEqual([]);
    expect(pullRequest(db)).toEqual({ format: syncFormat, have: {} });
    expect(hasLoaded(db)).toBe(true);

    await pullInto(db, api);
    expect(librarySummary(db).books).toBe(1);
  });

  test("drops and creates again only a table that changed otherwise", async () => {
    const { db, api } = await pulledCopy();
    db.insert(contact).values({ id: "nina", name: "Nina" }).run();
    // An older app kept the books' page count as text.
    db.run(sql`alter table "book" rename column "page_count" to "old"`);
    db.run(sql`alter table "book" add column "page_count" text`);
    db.run(sql`alter table "book" drop column "old"`);
    db.update(meta)
      .set({ value: "tables of an older app" })
      .where(eq(meta.key, "schema"))
      .run();

    prepareLocalDb(db);
    expect(db.select().from(book).all()).toEqual([]);
    expect(db.select().from(contact).all()).toHaveLength(1);
    expect(
      db
        .all<{ name: string; type: string }>(sql`pragma table_info("book")`)
        .find((c) => c.name === "page_count")
        ?.type.toLowerCase(),
    ).toBe("integer");
    expect(pullRequest(db)).toEqual({ format: syncFormat, have: {} });
    expect(hasLoaded(db)).toBe(false);

    await pullInto(db, api);
    expect(librarySummary(db).books).toBe(1);
    expect(hasLoaded(db)).toBe(true);
  });

  test("holds durations and time entries, which sync format 2 carries", async () => {
    const { admin } = await signInAdmin(createTestApp());
    const listened = await ok(
      admin.api.books.$post({
        json: {
          title: "Dune",
          authors: [],
          duration: 36_000_000,
          copy: {},
        },
      }),
    );
    await ok(
      admin.api.reading.books[":bookId"].$put({
        param: { bookId: listened.id },
        json: { status: "reading", date: "2026-03-01" },
      }),
    );
    await ok(
      admin.api.reading.books[":bookId"].progress.$post({
        param: { bookId: listened.id },
        json: { date: "2026-03-02", time: 21_600_000 },
      }),
    );
    const db = localCopy();
    expect(pullRequest(db).format).toBe(syncFormat);

    await pullInto(db, admin.api);
    expect(db.select().from(book).get()?.duration).toBe(36_000_000);
    expect(db.select().from(readingProgress).get()).toMatchObject({
      page: null,
      time: 21_600_000,
    });
  });

  test("holds series and each book's place in one, which sync format 5 carries", async () => {
    const { admin } = await signInAdmin(createTestApp());
    const dune = await ok(admin.api.series.$post({ json: { name: "Dune" } }));
    await ok(
      admin.api.books.$post({
        json: {
          title: "Dune Messiah",
          authors: [],
          seriesId: dune.id,
          seriesPosition: 1.5,
          copy: {},
        },
      }),
    );
    const db = localCopy();
    await pullInto(db, admin.api);
    expect(db.select().from(series).all()).toEqual([
      {
        id: dune.id,
        name: "Dune",
        foldedName: "dune",
        createdAt: dune.createdAt,
      },
    ]);
    expect(db.select().from(book).get()).toMatchObject({
      seriesId: dune.id,
      seriesPosition: 1.5,
    });
  });

  test("changes a copy of an older app and keeps what only the phone knows", async () => {
    // What the runs found and the positions' revision live in `meta`.
    const { db, api } = await pulledCopy();
    const bookId = db.select({ id: book.id }).from(book).get()?.id ?? "";
    setReadingStatus(
      db,
      { userId: "admin", newId: () => crypto.randomUUID() },
      { bookId, status: "want", date: "2026-11-20" },
    );
    db.insert(setting).values({ key: "theme", value: "dark" }).run();
    db.insert(meta)
      .values({ key: "sync", value: JSON.stringify({ syncedAt: 1234 }) })
      .run();
    db.update(meta)
      .set({ value: "tables of format 1" })
      .where(eq(meta.key, "schema"))
      .run();

    prepareLocalDb(db);
    expect(librarySummary(db).books).toBe(1);
    expect(waitingCount(db)).toBe(1);
    expect(db.select().from(setting).all()).toHaveLength(1);
    expect(syncState(db).syncedAt).toBe(1234);

    await pullInto(db, api);
    expect(librarySummary(db).books).toBe(1);
  });
});

describe("kept tables", () => {
  // The phone's driver leaves the statement of a raw one-row read (`get`)
  // open, and SQLite refuses to drop a table while a read is open. Node's
  // driver closes it, so only the way the version is read can be checked here.
  test("read their version with a statement that runs to its end", () => {
    const onlyAll = {
      all: () => [{ user_version: 2 }],
    } as unknown as LocalDb;
    expect(keptVersion(onlyAll)).toBe(2);
  });

  test("are built by their migrations as schema.ts describes them", () => {
    const db = localCopy();
    expect(keptVersion(db)).toBe(keptMigrations.length);
    for (const table of keptTables) {
      const { name, columns } = getTableConfig(table);
      const built = db.all<{ name: string; type: string; pk: number }>(
        sql.raw(`pragma table_info("${name}")`),
      );
      expect(
        built.map((c) => [c.name, c.type.toLowerCase(), c.pk > 0]).sort(),
        name,
      ).toEqual(columns.map((c) => [c.name, c.getSQLType(), c.primary]).sort());
    }
  });

  test("run each migration once", () => {
    const db = localCopy();
    db.insert(setting).values({ key: "theme", value: "dark" }).run();
    prepareLocalDb(db);
    expect(keptVersion(db)).toBe(keptMigrations.length);
    expect(db.select().from(setting).all()).toHaveLength(1);
  });

  test("of the 1.0 app are brought up to date with their rows, and its queue is sent", async () => {
    const h = await queueHousehold(createTestApp());
    const { db, books, copies } = h;
    // The database as the 1.0 app left it: no migration counted, its queue of
    // HTTP requests, the rest of what only the phone knows, and copy tables
    // of its own.
    db.run(sql`drop table "queued_change"`);
    db.run(sql`drop table "download"`);
    db.run(sql`drop table "mark"`);
    db.run(sql`drop table "shared_highlight"`);
    db.run(sql`drop table "shelf_check"`);
    db.run(sql`pragma user_version = 0`);
    keptMigrations[0]?.(db);
    db.update(meta)
      .set({ value: "tables of the 1.0 app" })
      .where(eq(meta.key, "schema"))
      .run();
    const readingId = crypto.randomUUID();
    const progressId = crypto.randomUUID();
    const loanId = crypto.randomUUID();
    const automaticId = crypto.randomUUID();
    const duneReading = getMyReading(db, h.admin.id, books.dune)?.current?.id;
    const v1 = [
      {
        kind: "status",
        method: "PUT",
        path: `/reading/books/${books.momo}`,
        body: {
          status: "reading",
          date: "2026-11-20",
          id: readingId,
          ifCurrent: null,
        },
        tables: ["reading"],
        refs: { bookId: books.momo, title: "Momo", readingId },
      },
      {
        kind: "progress",
        method: "POST",
        path: `/reading/books/${books.momo}/progress`,
        body: {
          date: "2026-11-21",
          page: 20,
          id: progressId,
          readingId,
          pageCount: 300,
        },
        tables: ["readingProgress", "book"],
        refs: { bookId: books.momo, title: "Momo", readingId, progressId },
      },
      {
        kind: "progress",
        method: "POST",
        path: `/reading/books/${books.dune}/progress`,
        body: {
          date: "2026-11-21",
          page: 250,
          id: automaticId,
          readingId: duneReading,
          automatic: true,
        },
        tables: ["readingProgress"],
        refs: {
          bookId: books.dune,
          title: "Dune",
          readingId: duneReading,
          progressId: automaticId,
          automatic: true,
        },
      },
      {
        kind: "lend",
        method: "POST",
        path: "/loans/lent",
        body: {
          copyId: copies.dune,
          contact: { name: "Nina" },
          startedOn: "2026-11-20",
          note: null,
          id: loanId,
        },
        tables: ["loan", "contact"],
        refs: {
          bookId: books.dune,
          title: "Dune",
          loanId,
          contactName: "Nina",
          contactId: crypto.randomUUID(),
        },
      },
      {
        kind: "return",
        method: "POST",
        path: `/loans/${h.hobbitLoan}/return`,
        body: { endedOn: "2026-11-21" },
        tables: ["loan"],
        refs: {
          bookId: books.hobbit,
          title: "The Hobbit",
          loanId: h.hobbitLoan,
          contactName: "Lena",
        },
      },
    ];
    for (const change of v1) {
      db.run(
        sql`insert into "queued_change" ("kind", "method", "path", "body", "user_id", "tables", "refs", "state", "queued_at", "attempts") values (${change.kind}, ${change.method}, ${change.path}, ${JSON.stringify(change.body)}, ${h.admin.id}, ${JSON.stringify(change.tables)}, ${JSON.stringify(change.refs)}, 'waiting', 1, 0)`,
      );
    }
    db.insert(toAdd)
      .values({
        isbn13: "9780140328721",
        destination: { kind: "reading-list" },
        scannedAt: 2,
      })
      .run();
    db.insert(readingPosition)
      .values({
        fileId: "f",
        locator: "{}",
        fraction: 0.5,
        reachedAt: 3,
        sent: false,
      })
      .run();
    db.run(
      sql`insert into "download" ("file_id", "book_id", "format", "how", "size", "downloaded_at") values ('f', ${books.dune}, 'epub', 'hand', 4, 5)`,
    );
    db.insert(setting).values({ key: "theme", value: "dark" }).run();
    db.insert(meta)
      .values({ key: "sync", value: JSON.stringify({ syncedAt: 6 }) })
      .run();
    const kept = () => ({
      toAdd: db.select().from(toAdd).all(),
      positions: db.select().from(readingPosition).all(),
      downloads: db.select().from(download).all(),
      settings: db.select().from(setting).all(),
    });
    const before = {
      toAdd: db.select().from(toAdd).all(),
      positions: db.select().from(readingPosition).all(),
      downloads: [
        {
          fileId: "f",
          bookId: books.dune,
          format: "epub",
          how: "hand",
          size: 4,
          sha256: null,
          downloadedAt: 5,
        },
      ],
      settings: db.select().from(setting).all(),
    };

    prepareLocalDb(db);
    expect(keptVersion(db)).toBe(keptMigrations.length);
    expect(kept()).toEqual(before);
    expect(syncState(db).syncedAt).toBe(6);
    expect(librarySummary(db).books).toBe(4);
    expect(
      db.select().from(queuedChange).orderBy(asc(queuedChange.seq)).all(),
    ).toEqual(
      v1.map((change, i) => ({
        seq: i + 1,
        kind: change.kind,
        intent: {
          ...(change.kind === "return"
            ? { loanId: h.hobbitLoan }
            : change.kind === "lend"
              ? {}
              : { bookId: change.refs.bookId }),
          ...change.body,
        },
        userId: h.admin.id,
        tables: change.tables,
        refs: change.refs,
        state: "waiting",
        errorCode: null,
        errorMessage: null,
        queuedAt: 1,
        attempts: 0,
        lastAttemptAt: null,
        failures: 0,
        sending: false,
        dependsOn: null,
      })),
    );

    await pullInto(db, h.admin.api);
    reapplyWaiting(db);
    expect(getMyReading(db, h.admin.id, books.momo)?.current?.page).toBe(20);
    h.net.fault = () => undefined;
    expect(await sync(db, h.server)).toEqual({ status: "synced" });
    expect(waitingCount(db)).toBe(0);
    expect(tablesOf(db)).toEqual(await h.serverTables());
    expect(getMyReading(db, h.admin.id, books.momo)?.current).toEqual(
      expect.objectContaining({ id: readingId, status: "reading", page: 20 }),
    );
    expect(getMyReading(db, h.admin.id, books.dune)?.current?.page).toBe(250);
    expect(listContacts(db).map((c) => c.name)).toContain("Nina");
    expect(listLoans(db, "returned").items.map((l) => l.id)).toEqual([
      h.hobbitLoan,
    ]);
    expect(kept()).toEqual(before);
  });

  test("leaves nothing of what was in the copy in the file once emptied", () => {
    const folder = mkdtempSync(join(tmpdir(), "hootshelf-"));
    const file = join(folder, "hootshelf.db");
    const db: LocalDb = drizzle(file);
    db.all(sql`pragma journal_mode = wal`);
    prepareLocalDb(db);
    const add = (id: string, value: string) =>
      db.insert(setting).values({ key: id, value }).run();
    const onDisk = () =>
      [file, `${file}-wal`]
        .filter((path) => existsSync(path))
        .map((path) => readFileSync(path, "latin1"))
        .join("");
    add("gone", "Deleted long ago");
    db.delete(setting).run();
    add("kept", "Still in the copy");
    expect(onDisk()).toContain("Still in the copy");

    emptyLocalDb(db);

    expect(onDisk()).not.toContain("Still in the copy");
    expect(onDisk()).not.toContain("Deleted long ago");
    rmSync(folder, { recursive: true });
  });
});
