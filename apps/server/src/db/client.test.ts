import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { migrationsFolder } from "../config.ts";
import { foldVersion } from "../features/books/fold.ts";
import { openDatabase } from "./client.ts";

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "hootshelf-migrate-"));
  dirs.push(dir);
  return dir;
}

/** A copy of the migrations folder that stops after the `tag` migration. */
function migrationsUpTo(tag: string) {
  const folder = tempDir();
  const journal = JSON.parse(
    readFileSync(join(migrationsFolder, "meta/_journal.json"), "utf8"),
  );
  const entries: { tag: string }[] = journal.entries.slice(
    0,
    journal.entries.findIndex((entry: { tag: string }) => entry.tag === tag) +
      1,
  );
  mkdirSync(join(folder, "meta"));
  writeFileSync(
    join(folder, "meta/_journal.json"),
    JSON.stringify({ ...journal, entries }),
  );
  for (const entry of entries) {
    cpSync(
      join(migrationsFolder, `${entry.tag}.sql`),
      join(folder, `${entry.tag}.sql`),
    );
  }
  return folder;
}

it("waits for locks, writes ahead and flushes every commit", () => {
  const sqlite = openDatabase(tempDir()).$client;
  const full = 2;
  expect(sqlite.pragma("synchronous", { simple: true })).toBe(full);
  expect(sqlite.pragma("busy_timeout", { simple: true })).toBe(5000);
  expect(sqlite.pragma("journal_mode", { simple: true })).toBe("wal");
  sqlite.close();
});

it("migrates a database that already holds data", () => {
  const dataDir = tempDir();
  const old = openDatabase(dataDir, migrationsUpTo("0000_init")).$client;
  old.exec(`
    insert into user (id, name, email, email_verified, created_at, updated_at)
      values ('u1', 'Mara', 'mara@example.net', 0, 0, 0);
    insert into book (id, title, authors, created_at, created_by, updated_at)
      values ('b1', 'Dune', '["Frank Herbert"]', 0, 'u1', 0);
    insert into copy (id, book_id, created_at, created_by)
      values ('c1', 'b1', 0, 'u1');
    insert into contact (id, name) values ('p1', 'Lena');
    insert into loan (id, direction, book_id, copy_id, contact_id, started_on)
      values ('l1', 'lent', 'b1', 'c1', 'p1', '2026-01-01');
    insert into reading (id, user_id, book_id, status, created_at, updated_at)
      values ('r1', 'u1', 'b1', 'read', 0, 0);
  `);
  old.close();

  const sqlite = openDatabase(dataDir).$client;

  expect(sqlite.prepare("select title from book").all()).toEqual([
    { title: "Dune" },
  ]);
  expect(sqlite.prepare("select copy_id from loan").all()).toEqual([
    { copy_id: "c1" },
  ]);
  expect(sqlite.prepare("select count(*) as n from copy").get()).toEqual({
    n: 1,
  });
  expect(sqlite.prepare("select count(*) as n from reading").get()).toEqual({
    n: 1,
  });
  sqlite.exec(`
    insert into book_file (id, book_id, format, path, size, sha256, upload_sha256, created_at)
      values ('f1', 'b1', 'epub', 'Herbert, Frank/Dune.epub', 1, 'a', 'a', 0);
  `);
  expect(sqlite.prepare("select is_protected from book_file").all()).toEqual([
    { is_protected: 0 },
  ]);
  expect(sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
  sqlite.close();
});

/** The server's migrations and one more, as an update brings it. */
function migrationsWith(sql: string) {
  const folder = tempDir();
  cpSync(migrationsFolder, folder, { recursive: true });
  const journalPath = join(folder, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8"));
  const when = journal.entries.at(-1).when + 1;
  journal.entries.push({ idx: 9999, when, tag: "next", breakpoints: true });
  writeFileSync(journalPath, JSON.stringify(journal));
  writeFileSync(join(folder, "next.sql"), sql);
  return folder;
}

const addsOrphan =
  "insert into copy (id, book_id, created_at) values ('c2', 'gone', 0);";

describe("an update of the database", () => {
  /** A library with one book, closed as a stopped server leaves it. */
  function library(extra = "") {
    const dataDir = tempDir();
    const sqlite = openDatabase(dataDir).$client;
    sqlite.pragma("foreign_keys = OFF");
    sqlite.exec(
      `insert into book (id, title, created_at, updated_at) values ('b1', 'Dune', 0, 0); ${extra}`,
    );
    sqlite.close();
    return { dataDir, copy: join(dataDir, "library.before-update.db") };
  }

  function contentOf(file: string) {
    const sqlite = new Database(file, { readonly: true });
    const all = (sql: string) => sqlite.prepare(sql).all();
    const content = {
      tables: all("select name, sql from sqlite_master order by name"),
      books: all("select id, title from book"),
      copies: all("select id, book_id from copy"),
      migrations: all("select hash, created_at from __drizzle_migrations"),
    };
    sqlite.close();
    return content;
  }

  const librarySide = (dataDir: string) =>
    readdirSync(dataDir).filter((name) => name.startsWith("library."));

  it("keeps a copy of the library from before it, only the newest", () => {
    const { dataDir, copy } = library();
    chmodSync(join(dataDir, "library.db"), 0o600);
    const before = contentOf(join(dataDir, "library.db"));
    expect(existsSync(copy)).toBe(false);
    writeFileSync(copy, "the copy of an earlier update");
    writeFileSync(`${copy}.tmp`, "half a copy, from a start that was killed");

    const sqlite = openDatabase(
      dataDir,
      migrationsWith("alter table book add column shelf text;"),
    ).$client;

    expect(sqlite.prepare("select shelf from book").all()).toEqual([
      { shelf: null },
    ]);
    sqlite.close();
    expect(contentOf(copy)).toEqual(before);
    expect(statSync(copy).mode & 0o777).toBe(0o600);
    expect(librarySide(dataDir)).toEqual([
      "library.before-update.db",
      "library.db",
    ]);
  });

  it("puts the library back when it leaves a row without its book", () => {
    const { dataDir, copy } = library();
    const before = contentOf(join(dataDir, "library.db"));

    expect(() => openDatabase(dataDir, migrationsWith(addsOrphan))).toThrow(
      expect.objectContaining({
        message: expect.stringMatching(
          new RegExp(`copy \\(1\\).*${copy.replaceAll(".", "\\.")}`, "s"),
        ),
      }),
    );

    expect(contentOf(join(dataDir, "library.db"))).toEqual(before);
    // No log of the failed update is left that SQLite would replay.
    expect(librarySide(dataDir)).toEqual(["library.db"]);
    openDatabase(dataDir).$client.close();
  });

  it("puts the library back when a migration fails", () => {
    const { dataDir } = library();
    const before = contentOf(join(dataDir, "library.db"));

    expect(() =>
      openDatabase(
        dataDir,
        migrationsWith(
          "delete from book;\n--> statement-breakpoint\ninsert into nowhere values (1);",
        ),
      ),
    ).toThrow(/nowhere/);

    expect(contentOf(join(dataDir, "library.db"))).toEqual(before);
    expect(librarySide(dataDir)).toEqual(["library.db"]);
    openDatabase(dataDir).$client.close();
  });

  it("does not run without a copy", () => {
    const { dataDir, copy } = library();
    const before = contentOf(join(dataDir, "library.db"));
    mkdirSync(copy);

    expect(() => openDatabase(dataDir, migrationsWith(addsOrphan))).toThrow(
      /could not be written.*EISDIR/s,
    );

    expect(contentOf(join(dataDir, "library.db"))).toEqual(before);
    expect(existsSync(`${copy}.tmp`)).toBe(false);
  });

  it("runs although a row had lost its book before it", () => {
    const { dataDir } = library(addsOrphan);

    const sqlite = openDatabase(
      dataDir,
      migrationsWith("alter table book add column shelf text;"),
    ).$client;

    expect(sqlite.prepare("select id from copy").all()).toEqual([{ id: "c2" }]);
    sqlite.close();
  });

  it("is not needed to start with a row that lost its book", () => {
    const { dataDir, copy } = library(addsOrphan);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    openDatabase(dataDir).$client.close();

    expect(warn.mock.calls.flat().join()).toMatch(/copy \(1\)/);
    expect(existsSync(copy)).toBe(false);
  });
});

it("adds the built-in genres to a library that already has books", () => {
  const dataDir = tempDir();
  const old = openDatabase(
    dataDir,
    migrationsUpTo("0003_stiff_the_stranger"),
  ).$client;
  old.exec(`
    insert into book (id, title, authors, sort_key, created_at, updated_at)
      values ('b1', 'Dune', '["Frank Herbert"]', 'Herbert, Frank', 0, 0);
    insert into copy (id, book_id, created_at) values ('c1', 'b1', 0);
  `);
  old.close();

  const sqlite = openDatabase(dataDir).$client;

  expect(sqlite.prepare("select title, genre_id from book").all()).toEqual([
    { title: "Dune", genre_id: null },
  ]);
  const genres = sqlite
    .prepare("select key, name from genre order by key")
    .all() as { key: string; name: string | null }[];
  expect(genres).toHaveLength(24);
  expect(genres.every((genre) => genre.name === null)).toBe(true);
  expect(genres.map((genre) => genre.key)).toContain("travel-guide");
  sqlite.close();
});

const foldedColumns =
  "select id, folded_title, folded_sort_key, folded_search_text from book order by id";

it("fills in the folded text of a library from before it was stored", () => {
  const dataDir = tempDir();
  const old = openDatabase(
    dataDir,
    migrationsUpTo("0004_keen_firebird"),
  ).$client;
  old.exec(`
    insert into book (id, title, authors, sort_key, created_at, updated_at)
      values ('b1', 'Äpfel', '["Émile Zola"]', 'Zola, Émile', 0, 0);
  `);
  old.close();

  const sqlite = openDatabase(dataDir).$client;

  expect(sqlite.prepare(foldedColumns).all()).toEqual([
    {
      id: "b1",
      folded_title: "apfel",
      folded_sort_key: "zola, emile",
      folded_search_text: "apfel\nemile zola",
    },
  ]);
  sqlite.close();
});

it("refolds only when fold_version is missing or changed", () => {
  const dataDir = tempDir();
  const first = openDatabase(dataDir).$client;
  expect(
    first.prepare("select value from meta where key = 'fold_version'").get(),
  ).toEqual({ value: foldVersion });
  first.exec(`
    insert into book (id, title, authors, sort_key, created_at, updated_at)
      values ('b1', 'Straße', '["Hans Müller"]', 'Müller, Hans', 0, 0),
             ('b2', 'Dune', '[]', '', 0, 0);
    update book set folded_title = 'strasse', folded_sort_key = 'mueller, hans',
      folded_search_text = 'old' where id = 'b1';
  `);
  first.close();

  // Same fold_version: refold does not run.
  const sameVersion = openDatabase(dataDir).$client;
  expect(sameVersion.prepare(foldedColumns).all()).toEqual([
    {
      id: "b1",
      folded_title: "strasse",
      folded_sort_key: "mueller, hans",
      folded_search_text: "old",
    },
    {
      id: "b2",
      folded_title: "",
      folded_sort_key: "",
      folded_search_text: "",
    },
  ]);
  // Simulate an older fold_version so the next start refolds.
  sameVersion.exec("update meta set value = '0' where key = 'fold_version'");
  sameVersion.close();

  const upgraded = openDatabase(dataDir).$client;
  expect(upgraded.prepare(foldedColumns).all()).toEqual([
    {
      id: "b1",
      folded_title: "strasse",
      folded_sort_key: "muller, hans",
      folded_search_text: "strasse\nhans muller",
    },
    {
      id: "b2",
      folded_title: "dune",
      folded_sort_key: "",
      folded_search_text: "dune",
    },
  ]);
  expect(
    upgraded.prepare("select value from meta where key = 'fold_version'").get(),
  ).toEqual({ value: foldVersion });
  upgraded.close();
});

it("keeps bookmarks when marks learn about highlights", () => {
  const dataDir = tempDir();
  const old = openDatabase(
    dataDir,
    migrationsUpTo("0020_greedy_nextwave"),
  ).$client;
  old.exec(`
    insert into user (id, name, email, email_verified, created_at, updated_at)
      values ('u1', 'Mara', 'mara@example.net', 0, 0, 0);
    insert into book (id, title, authors, created_at, created_by, updated_at)
      values ('b1', 'Dune', '["Frank Herbert"]', 0, 'u1', 0);
    insert into mark (id, user_id, book_id, format, locator, note, created_at, updated_at)
      values ('m1', 'u1', 'b1', 'pdf', '3', 'Here', 1, 2);
  `);
  old.close();

  const sqlite = openDatabase(dataDir).$client;

  expect(
    sqlite.prepare("select kind, colour, shared_at, note from mark").all(),
  ).toEqual([
    { kind: "bookmark", colour: null, shared_at: null, note: "Here" },
  ]);
  sqlite.close();
});
