import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { pathsIn } from "../config.ts";
import { recoverReplacements } from "../features/files/replacements.ts";
import { copyMigrationsBefore } from "../test/migrations.ts";
import { openDatabase } from "./client.ts";
import { audioTrack } from "./schema.ts";

const dir = mkdtempSync(join(tmpdir(), "hootshelf-track-paths-"));
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

it("completes track paths so that a move recorded before the update is undone", async () => {
  const migrations = join(dir, "migrations");
  copyMigrationsBefore(migrations, "0025_complete_track_paths");
  const old = openDatabase(dir, migrations).$client;
  old.exec(`
    insert into book (id, title, created_at, updated_at) values ('b1', 'Two Files', 1, 1);
    insert into book_file (id, book_id, format, path, size, sha256, upload_sha256, created_at) values
      ('f1', 'b1', 'audio', 'Author, Ada/Two Files', 1, 'x', 'x', 1);
    insert into audio_track (id, file_id, position, path, size, duration, sha256, title) values
      ('t1', 'f1', 0, 'CD 1/01 one.mp3', 1, 1000, 'x', 'One');
  `);
  old.prepare("insert into meta (key, value) values (?, ?)").run(
    "pending_replace:11111111-1111-4111-8111-111111111111",
    JSON.stringify({
      root: "audiobook",
      fileId: "f1",
      target: null,
      aside: { path: "Author, Ada/Renamed", from: "Author, Ada/Two Files" },
    }),
  );
  old.close();
  const audiobookDir = join(dir, "audiobooks");
  const moved = join(audiobookDir, "Author, Ada/Renamed/CD 1");
  mkdirSync(moved, { recursive: true });
  writeFileSync(join(moved, "01 one.mp3"), "audio");

  const db = openDatabase(dir);
  vi.spyOn(console, "log").mockImplementation(() => {});
  await recoverReplacements(
    db,
    pathsIn({ dataDir: dir, audiobookDir, ebookDir: join(dir, "ebooks") }),
  );

  const path = db.select().from(audioTrack).get()?.path ?? "";
  expect(path).toBe("Author, Ada/Two Files/CD 1/01 one.mp3");
  expect(existsSync(join(audiobookDir, path))).toBe(true);
  db.$client.close();
});
