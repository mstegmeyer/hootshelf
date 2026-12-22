import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { link } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { testClock } from "../../test/clock.ts";
import { image } from "../../test/epub.ts";
import { saveCover } from "../books/covers.ts";
import { backUpIfDue } from "./service.ts";

vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  return { ...fs, link: vi.fn(fs.link) };
});

const day = 24 * 60 * 60 * 1000;
const dirs: string[] = [];

afterEach(() => {
  vi.mocked(link).mockReset();
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const tempDir = (name: string) => {
  const dir = mkdtempSync(join(tmpdir(), `hootshelf-${name}-`));
  dirs.push(dir);
  return dir;
};

function library(env: Record<string, string> = {}) {
  const backupDir = tempDir("backup");
  const clock = testClock(Date.parse("2026-12-22T10:00:00Z"));
  const app = createTestApp({ BACKUP_DIR: backupDir, ...env }, { clock });
  const older = (...days: string[]) => {
    for (const name of days) {
      mkdirSync(join(backupDir, name));
      writeFileSync(join(backupDir, name, "library.db"), "");
    }
  };
  return {
    ...app,
    backupDir,
    clock,
    older,
    backUp: () => backUpIfDue(app),
  };
}

type Library = ReturnType<typeof library>;

async function withCover(t: Library) {
  const token = await t.setupAdmin();
  const id = bareBook(t.db, { title: "Covered" });
  const cover = await saveCover(t.db, t.paths, id, await image("png"));
  return { token, id, cover };
}

const inDay = (t: Library, date: string, cover: string) =>
  statSync(join(t.backupDir, date, "covers", cover));

async function backUpTwoDays(t: Library, between: () => void = () => {}) {
  await t.backUp();
  t.clock.advance(day);
  between();
  await t.backUp();
}

it("restores books, covers and sign-ins from a backup made while writing", async () => {
  const t = library();
  const { token, id } = await withCover(t);
  const running = t.backUp();
  for (let n = 0; n < 50; n++) bareBook(t.db, { title: `Later ${n}` });
  const folder = await running;
  expect(folder).toBe(join(t.backupDir, "2026-12-22"));
  expect(statSync(folder as string).mode & 0o777).toBe(0o700);

  const dataDir = tempDir("restored");
  cpSync(folder as string, dataDir, { recursive: true });
  const restored = createTestApp({}, { dataDir });
  expect(restored.db.$client.pragma("integrity_check", { simple: true })).toBe(
    "ok",
  );
  // Needs the old session, the book and its cover.
  const res = await restored.request(`/api/v1/books/${id}/cover`, { token });
  expect(res.status).toBe(200);
});

it("makes one backup a day", async () => {
  const t = library();
  expect(await t.backUp()).not.toBeNull();
  expect(await t.backUp()).toBeNull();
  t.clock.advance(day);
  expect(await t.backUp()).toBe(join(t.backupDir, "2026-12-23"));
});

it("makes none without the setting or in the demo", async () => {
  expect(await library({ BACKUP_DIR: "" }).backUp()).toBeNull();
  expect(await library({ DEMO: "on" }).backUp()).toBeNull();
});

it("deletes the backups no longer kept, and nothing else", async () => {
  const t = library({
    BACKUP_KEEP_DAILY: "2",
    BACKUP_KEEP_WEEKLY: "0",
    BACKUP_KEEP_MONTHLY: "0",
  });
  t.older("2026-12-20", "2026-12-21");
  mkdirSync(join(t.backupDir, "2019-07-14")); // photos: no library.db
  mkdirSync(join(t.backupDir, "2026-13-01"));
  writeFileSync(join(t.backupDir, "notes.txt"), "");
  await t.backUp();
  expect(readdirSync(t.backupDir).sort()).toEqual([
    "2019-07-14",
    "2026-12-21",
    "2026-12-22",
    "2026-13-01",
    "notes.txt",
  ]);
});

it("keeps today's backup beside ones from the future", async () => {
  const t = library({
    BACKUP_KEEP_DAILY: "1",
    BACKUP_KEEP_WEEKLY: "0",
    BACKUP_KEEP_MONTHLY: "0",
  });
  t.older("2031-01-01");
  await t.backUp();
  expect(existsSync(join(t.backupDir, "2026-12-22", "library.db"))).toBe(true);
  expect(await t.backUp()).toBeNull();
});

it("leaves no dated folder and deletes nothing when it fails", async () => {
  const t = library({
    BACKUP_KEEP_DAILY: "1",
    BACKUP_KEEP_WEEKLY: "0",
    BACKUP_KEEP_MONTHLY: "0",
  });
  t.older("2026-12-20", "2026-12-21");
  const secret = join(t.paths.dataDir, "auth-secret");
  rmSync(secret);
  mkdirSync(secret); // cannot be copied as a file
  await expect(t.backUp()).rejects.toThrow();
  expect(readdirSync(t.backupDir).sort()).toEqual(["2026-12-20", "2026-12-21"]);
  expect(existsSync(t.paths.backupWorkDir)).toBe(false);
});

it("removes what an interrupted backup left", async () => {
  const t = library();
  mkdirSync(join(t.backupDir, ".2026-12-21.partial"));
  mkdirSync(t.paths.backupWorkDir);
  writeFileSync(join(t.paths.backupWorkDir, "library.db"), "cut off");
  await t.backUp();
  expect(readdirSync(t.backupDir)).toEqual(["2026-12-22"]);
  expect(existsSync(t.paths.backupWorkDir)).toBe(false);
});

it("is refused, not created, when the folder is missing", async () => {
  const t = library();
  rmSync(t.backupDir, { recursive: true });
  await expect(t.backUp()).rejects.toThrow();
  expect(existsSync(t.backupDir)).toBe(false);
});

it("links a cover the last backup already has", async () => {
  const t = library();
  const { cover } = await withCover(t);
  await backUpTwoDays(t);
  expect(inDay(t, "2026-12-23", cover).ino).toBe(
    inDay(t, "2026-12-22", cover).ino,
  );
});

it("copies covers where the file system cannot link", async () => {
  const t = library();
  const { cover } = await withCover(t);
  await backUpTwoDays(t, () => {
    vi.mocked(link).mockRejectedValue(
      Object.assign(new Error("no links here"), { code: "ENOTSUP" }),
    );
  });
  const copied = inDay(t, "2026-12-23", cover);
  expect(copied.ino).not.toBe(inDay(t, "2026-12-22", cover).ino);
  expect(copied.size).toBe(statSync(join(t.paths.coversDir, cover)).size);
});

it("replaces a cover that the last backup caught half written", async () => {
  const t = library();
  const { cover } = await withCover(t);
  await backUpTwoDays(t, () => {
    writeFileSync(join(t.backupDir, "2026-12-22", "covers", cover), "x");
  });
  expect(inDay(t, "2026-12-23", cover).size).toBe(
    statSync(join(t.paths.coversDir, cover)).size,
  );
});

it("leaves out a cover removed meanwhile", async () => {
  const t = library();
  await withCover(t);
  symlinkSync("missing", join(t.paths.coversDir, "gone.jpg"));
  await t.backUp();
  expect(readdirSync(join(t.backupDir, "2026-12-22", "covers"))).not.toContain(
    "gone.jpg",
  );
});
