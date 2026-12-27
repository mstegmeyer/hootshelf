import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import {
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from "drizzle-kit/api";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copyMigrationsBefore } from "../test/migrations.ts";
import { openDatabase } from "./client.ts";
import * as schema from "./schema.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "hootshelf-schema-"));
  dirs.push(dir);
  return dir;
}

async function databaseFromSchema() {
  const statements = await generateSQLiteMigration(
    await generateSQLiteDrizzleJson({}),
    await generateSQLiteDrizzleJson(schema),
  );
  const sqlite = new Database(join(tempDir(), "fresh.db"));
  for (const statement of statements) sqlite.exec(statement);
  return sqlite;
}

type Row = Record<string, unknown>;
const byName = (a: Row, b: Row) => String(a.name).localeCompare(String(b.name));

/** Tables, columns, indexes, foreign keys and checks, in a stable order. */
function structure(sqlite: Database.Database) {
  const tables = sqlite
    .prepare(
      `select m.name, m.sql from sqlite_master m
         join pragma_table_list l
           on l.name = m.name and l.schema = 'main' and l.type = 'table'
         where m.name not like 'sqlite_%' and m.name != '__drizzle_migrations'
         order by m.name`,
    )
    .all() as { name: string; sql: string }[];
  return Object.fromEntries(
    tables.map(({ name, sql }) => [
      name,
      {
        columns: (sqlite.pragma(`table_info(${name})`) as Row[])
          .map(({ cid: _, ...column }) => column)
          .sort(byName),
        indexes: (sqlite.pragma(`index_list(${name})`) as Row[])
          .map((index) => ({
            name: index.name,
            unique: index.unique,
            columns: (sqlite.pragma(`index_info(${index.name})`) as Row[]).map(
              (column) => column.name,
            ),
          }))
          .sort(byName),
        foreignKeys: (sqlite.pragma(`foreign_key_list(${name})`) as Row[])
          .map(({ id: _, seq: __, ...key }) => key)
          .sort((a, b) => String(a.from).localeCompare(String(b.from))),
        checks: [...sql.matchAll(/CONSTRAINT "(\w+)" CHECK/g)]
          .map((match) => match[1])
          .sort(),
      },
    ]),
  );
}

it("builds the same database from the migrations as from schema.ts", async () => {
  const migrated = openDatabase(tempDir()).$client;
  const fresh = await databaseFromSchema();

  // A difference means a schema change without `pnpm db:generate`, or a
  // migration edited by hand that no longer matches the schema.
  expect(structure(migrated)).toEqual(structure(fresh));
  migrated.close();
  fresh.close();
});

/** A data folder whose database has every migration before `tag`. */
function databaseBefore(tag: string) {
  const dataDir = tempDir();
  const before = tempDir();
  copyMigrationsBefore(before, tag);
  return { dataDir, old: openDatabase(dataDir, before).$client };
}

it("keeps page entries through the listening-time migration", () => {
  const { dataDir, old } = databaseBefore("0008_smooth_speed_demon");
  old.exec(`
    insert into user (id, name, email, created_at, updated_at) values ('u1', 'A', 'a@example.com', 1, 1);
    insert into book (id, title, created_at, created_by, updated_at) values ('b1', 'T', 1, 'u1', 1);
    insert into reading (id, user_id, book_id, status, created_at, updated_at) values ('r1', 'u1', 'b1', 'reading', 1, 1);
    insert into reading_progress (id, reading_id, date, page) values ('p1', 'r1', '2026-01-02', 40);
  `);
  old.close();

  const migrated = openDatabase(dataDir).$client;
  expect(
    migrated.prepare("select id, date, page, time from reading_progress").all(),
  ).toEqual([{ id: "p1", date: "2026-01-02", page: 40, time: null }]);
  migrated.close();
});

it("mends rows that the constraints migration would refuse", () => {
  const { dataDir, old } = databaseBefore("0010_ordinary_thunderbolt");
  old.exec(`
    insert into user (id, name, email, created_at, updated_at) values ('u1', 'A', 'a@example.com', 1, 1);
    insert into book (id, title, page_count, duration, created_at, updated_at) values
      ('b1', 'Zero', 0, 0, 1, 1), ('b2', 'Fine', 300, 3600000, 1, 1);
    insert into copy (id, book_id, created_at) values ('c1', 'b1', 1);
    insert into contact (id, name) values ('k1', 'Lena');
    insert into loan (id, direction, book_id, copy_id, contact_id, started_on, ended_on) values
      ('l1', 'lent', 'b1', 'c1', 'k1', '2026-01-01', null),
      ('l2', 'lent', 'b1', 'c1', 'k1', '2026-02-01', null),
      ('l3', 'borrowed', 'b2', null, 'k1', '2026-03-05', '2026-03-01');
    insert into reading (id, user_id, book_id, status, created_at, updated_at) values ('r1', 'u1', 'b2', 'reading', 1, 1);
    insert into reading_progress (id, reading_id, date, page, time) values
      ('p1', 'r1', '2026-01-02', -3, null), ('p2', 'r1', '2026-01-03', null, -10);
  `);
  old.close();

  const migrated = openDatabase(dataDir).$client;
  expect(
    migrated
      .prepare("select id, page_count, duration from book order by id")
      .all(),
  ).toEqual([
    { id: "b1", page_count: null, duration: null },
    { id: "b2", page_count: 300, duration: 3600000 },
  ]);
  expect(
    migrated.prepare("select id, ended_on from loan order by id").all(),
  ).toEqual([
    { id: "l1", ended_on: "2026-02-01" },
    { id: "l2", ended_on: null },
    { id: "l3", ended_on: "2026-03-05" },
  ]);
  expect(
    migrated
      .prepare("select id, page, time from reading_progress order by id")
      .all(),
  ).toEqual([
    { id: "p1", page: 0, time: null },
    { id: "p2", page: null, time: 0 },
  ]);
  migrated.close();
});

it("names the model of the transcripts made in the browser", () => {
  const { dataDir, old } = databaseBefore("0029_speech_model");
  old.exec(`
    insert into book (id, title, created_at, updated_at) values ('b1', 'T', 1, 1), ('b2', 'U', 1, 1);
    insert into book_file (id, book_id, format, path, size, sha256, upload_sha256, created_at) values
      ('f1', 'b1', 'audio', 'one.m4b', 1, 'a', 'a', 1), ('f2', 'b2', 'audio', 'two.m4b', 1, 'b', 'b', 1);
    insert into transcript (id, file_id, created_at, until, in_browser) values
      (1, 'f1', 1, 5000, 1), (2, 'f2', 1, null, 0);
  `);
  old.close();

  const migrated = openDatabase(dataDir).$client;
  expect(
    migrated.prepare("select id, until, model from transcript").all(),
  ).toEqual([
    { id: 1, until: 5000, model: "Cohere Transcribe 2.0" },
    { id: 2, until: null, model: null },
  ]);
  migrated.close();
});

it("numbers the stored positions in the order they were reached", () => {
  const { dataDir, old } = databaseBefore("0011_brave_blue_shield");
  old.exec(`
    insert into user (id, name, email, created_at, updated_at) values ('u1', 'A', 'a@example.com', 1, 1);
    insert into book (id, title, created_at, updated_at) values ('b1', 'T', 1, 1);
    insert into book_file (id, book_id, format, path, size, sha256, upload_sha256, created_at) values
      ('f1', 'b1', 'epub', 'a.epub', 1, 'x', 'x', 1), ('f2', 'b1', 'pdf', 'a.pdf', 1, 'y', 'y', 1);
    insert into reading_position (id, user_id, file_id, locator, fraction, reached_at) values
      ('p1', 'u1', 'f1', 'a', 0.5, 2000), ('p2', 'u1', 'f2', 'b', 0.1, 1000);
  `);
  old.close();

  const migrated = openDatabase(dataDir).$client;
  expect(
    migrated
      .prepare("select id, revision from reading_position order by id")
      .all(),
  ).toEqual([
    { id: "p1", revision: 2 },
    { id: "p2", revision: 1 },
  ]);
  expect(
    migrated
      .prepare("select value from meta where key = 'reading_position_revision'")
      .get(),
  ).toEqual({ value: "2" });
  migrated.close();
});

it("turns metadata_source into JSON arrays and drops book_identifier.label", () => {
  const { dataDir, old } = databaseBefore("0012_bent_wither");
  old.exec(`
    insert into book (id, title, metadata_source, created_at, updated_at) values
      ('b1', 'None', null, 1, 1),
      ('b2', 'Blank', '', 1, 1),
      ('b3', 'Single', 'dnb', 1, 1),
      ('b4', 'Several', 'openlibrary,googlebooks', 1, 1);
    insert into book_identifier (id, book_id, isbn13, label) values
      ('i1', 'b1', '9780441013593', 'paperback');
  `);
  old.close();

  const migrated = openDatabase(dataDir).$client;
  expect(
    migrated.prepare("select id, metadata_source from book order by id").all(),
  ).toEqual([
    { id: "b1", metadata_source: "[]" },
    { id: "b2", metadata_source: "[]" },
    { id: "b3", metadata_source: '["dnb"]' },
    { id: "b4", metadata_source: '["openlibrary","googlebooks"]' },
  ]);
  expect(
    migrated.prepare("select id, book_id, isbn13 from book_identifier").all(),
  ).toEqual([{ id: "i1", book_id: "b1", isbn13: "9780441013593" }]);
  migrated.close();
});

it("has the full-text index that schema.ts cannot describe", () => {
  const sqlite = openDatabase(tempDir()).$client;
  const virtual = sqlite
    .prepare(
      "select name from pragma_table_list where schema = 'main' and type = 'virtual'",
    )
    .pluck()
    .all();
  expect(virtual).toEqual(["transcript_index"]);
  expect(
    sqlite
      .prepare("select sql from sqlite_master where name = 'transcript_index'")
      .pluck()
      .get(),
  ).toContain("content='', contentless_delete=1, tokenize='ascii'");
  sqlite.close();
});

describe("constraints", () => {
  let sqlite: Database.Database;
  beforeEach(() => {
    sqlite = openDatabase(tempDir()).$client;
    sqlite.exec(`
      insert into book (id, title, created_at, updated_at) values ('b1', 'T', 1, 1);
      insert into copy (id, book_id, created_at) values ('c1', 'b1', 1);
      insert into contact (id, name) values ('k1', 'Lena');
      insert into loan (id, direction, book_id, copy_id, contact_id, started_on) values
        ('l1', 'lent', 'b1', 'c1', 'k1', '2026-01-01');
    `);
  });
  afterEach(() => sqlite.close());

  const lend = (id: string, endedOn: string | null) =>
    sqlite
      .prepare(
        `insert into loan (id, direction, book_id, copy_id, contact_id, started_on, ended_on)
           values (?, 'lent', 'b1', 'c1', 'k1', '2026-02-01', ?)`,
      )
      .run(id, endedOn);

  it("refuses to lend a copy that is lent out", () => {
    expect(() => lend("l2", null)).toThrow(/UNIQUE constraint failed/);
    // Finished loans of the copy are history and may be many.
    lend("l2", "2026-02-03");
    lend("l3", "2026-02-04");
  });

  it("refuses a loan that ends before it starts", () => {
    expect(() =>
      sqlite.exec("update loan set ended_on = '2025-12-31' where id = 'l1'"),
    ).toThrow(/loan_dates_check/);
    expect(() =>
      sqlite.exec(
        "insert into loan (id, direction, book_id, contact_id, started_on) values ('l9', 'given', 'b1', 'k1', '2026-01-01')",
      ),
    ).toThrow(/loan_direction_value_check/);
  });

  it("refuses page counts, durations and progress out of range", () => {
    for (const set of [
      "page_count = 0",
      "page_count = -1",
      "duration = 0",
      "duration = -1",
    ]) {
      expect(() =>
        sqlite.exec(`update book set ${set} where id = 'b1'`),
      ).toThrow(/CHECK constraint failed/);
    }
    sqlite.exec(`
      insert into user (id, name, email, created_at, updated_at) values ('u1', 'A', 'a@example.com', 1, 1);
      insert into reading (id, user_id, book_id, status, created_at, updated_at) values ('r1', 'u1', 'b1', 'reading', 1, 1);
      insert into reading_progress (id, reading_id, date, page) values ('p0', 'r1', '2026-01-02', 0);
    `);
    expect(() =>
      sqlite.exec(
        "insert into reading_progress (id, reading_id, date, page) values ('p1', 'r1', '2026-01-02', -1)",
      ),
    ).toThrow(/reading_progress_range_check/);
    expect(() =>
      sqlite.exec(
        "insert into reading_progress (id, reading_id, date, time) values ('p2', 'r1', '2026-01-02', -1)",
      ),
    ).toThrow(/reading_progress_range_check/);
  });
});
