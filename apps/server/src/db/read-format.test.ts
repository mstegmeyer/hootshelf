import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { copyMigrationsBefore } from "../test/migrations.ts";
import { openDatabase } from "./client.ts";

const dir = mkdtempSync(join(tmpdir(), "hootshelf-read-format-"));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("fills in the format of finished reads where only one is likely", () => {
  const migrations = join(dir, "migrations");
  copyMigrationsBefore(migrations, "0031_read_format");
  const old = openDatabase(dir, migrations).$client;
  old.exec(`
    insert into user (id, name, email, created_at, updated_at) values ('u1', 'Ada', 'ada@example.com', 1, 1);
    insert into book (id, title, created_at, updated_at) values
      ('listened', 'Listened', 1, 1),
      ('two-copies', 'Two Copies', 1, 1),
      ('two-ebooks', 'Two E-Books', 1, 1),
      ('both', 'Both', 1, 1),
      ('nothing', 'Nothing', 1, 1),
      ('audio-only', 'Audio Only', 1, 1),
      ('unfinished', 'Unfinished', 1, 1);
    insert into copy (id, book_id, created_at) values
      ('c1', 'listened', 1),
      ('c2', 'two-copies', 1),
      ('c3', 'two-copies', 1),
      ('c4', 'both', 1),
      ('c5', 'unfinished', 1);
    insert into book_file (id, book_id, format, path, size, sha256, upload_sha256, created_at) values
      ('f1', 'two-ebooks', 'epub', 'a.epub', 1, 'a', 'a', 1),
      ('f2', 'two-ebooks', 'pdf', 'a.pdf', 1, 'b', 'b', 1),
      ('f3', 'both', 'epub', 'b.epub', 1, 'c', 'c', 1),
      ('f4', 'audio-only', 'audio', 'c.mp3', 1, 'd', 'd', 1);
    insert into reading (id, user_id, book_id, status, created_at, updated_at) values
      ('listened', 'u1', 'listened', 'read', 1, 1),
      ('two-copies', 'u1', 'two-copies', 'read', 1, 1),
      ('two-ebooks', 'u1', 'two-ebooks', 'read', 1, 1),
      ('both', 'u1', 'both', 'read', 1, 1),
      ('nothing', 'u1', 'nothing', 'read', 1, 1),
      ('audio-only', 'u1', 'audio-only', 'read', 1, 1),
      ('unfinished', 'u1', 'unfinished', 'reading', 1, 1);
    insert into reading_progress (id, reading_id, date, page, time) values
      ('p1', 'listened', '2026-01-01', null, 1000),
      ('p2', 'two-copies', '2026-01-01', 10, null);
    update reading set rating = 4, note = 'Good', started_on = '2026-01-01', ended_on = '2026-02-01'
      where id = 'two-copies';
  `);
  old.close();

  const db = openDatabase(dir).$client;
  expect(
    Object.fromEntries(
      db.prepare("select id, format from reading").raw().all() as [
        string,
        string | null,
      ][],
    ),
  ).toEqual({
    listened: "audiobook",
    "two-copies": "print",
    "two-ebooks": "ebook",
    both: null,
    nothing: null,
    "audio-only": "audiobook",
    unfinished: null,
  });
  // The migration may rebuild the table, which must lose nothing.
  expect(
    db
      .prepare(
        "select rating, note, started_on, ended_on from reading where id = 'two-copies'",
      )
      .get(),
  ).toEqual({
    rating: 4,
    note: "Good",
    started_on: "2026-01-01",
    ended_on: "2026-02-01",
  });
  expect(
    db.prepare("select id, automatic from reading_progress order by id").all(),
  ).toEqual([
    { id: "p1", automatic: 0 },
    { id: "p2", automatic: 0 },
  ]);
  db.close();
});
