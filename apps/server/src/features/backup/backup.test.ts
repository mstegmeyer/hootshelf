import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { copyFile, link, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";
import { afterEach, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { testClock } from "../../test/clock.ts";
import { image } from "../../test/epub.ts";
import { saveCover } from "../books/covers.ts";
import { backUpIfDue, startBackups } from "./service.ts";

vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  return {
    ...fs,
    copyFile: vi.fn(fs.copyFile),
    link: vi.fn(fs.link),
    rm: vi.fn(fs.rm),
  };
});

const day = 24 * 60 * 60 * 1000;
const dirs: string[] = [];

afterEach(() => {
  for (const mocked of [copyFile, link, rm]) vi.mocked(mocked).mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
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

const actualFs = () =>
  vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");

const fsError = (code: string) => Object.assign(new Error(code), { code });

async function failDeletingOnce(isTarget: (path: string) => boolean) {
  const fs = await actualFs();
  let failed = false;
  vi.mocked(rm).mockImplementation(async (path, options) => {
    if (!failed && isTarget(String(path))) {
      failed = true;
      throw fsError("EBUSY");
    }
    await fs.rm(path, options);
  });
}

const quietWarnings = () =>
  vi.spyOn(console, "warn").mockImplementation(() => {});

const onlyToday = {
  BACKUP_KEEP_DAILY: "1",
  BACKUP_KEEP_WEEKLY: "0",
  BACKUP_KEEP_MONTHLY: "0",
};

/** Writes books for as long as SQLite copies, and counts them. */
async function writeWhileCopying(t: Library, running: Promise<unknown>) {
  let done = false;
  let copying = false;
  let written = 0;
  const sqlite = t.db.$client;
  const copy = sqlite.backup.bind(sqlite);
  vi.spyOn(sqlite, "backup").mockImplementation((file) => {
    copying = true;
    return copy(file).finally(() => {
      copying = false;
    });
  });
  const settled = running.finally(() => {
    done = true;
  });
  while (!done) {
    if (copying) bareBook(t.db, { title: `Later ${written++}` });
    await nextTurn();
  }
  await settled;
  return written;
}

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
  // More than the 100 pages that SQLite copies per turn of the event loop.
  for (let n = 0; n < 300; n++) {
    bareBook(t.db, { title: `Early ${n}`, description: "x".repeat(4000) });
  }
  const running = t.backUp();
  expect(await writeWhileCopying(t, running)).toBeGreaterThan(0);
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
  const { cover } = await withCover(t);
  const fs = await actualFs();
  vi.mocked(copyFile).mockImplementation(async (source, target, mode) => {
    if (String(source) === join(t.paths.coversDir, cover)) rmSync(source);
    await fs.copyFile(source, target, mode);
  });
  await t.backUp();
  expect(readdirSync(join(t.backupDir, "2026-12-22", "covers"))).not.toContain(
    cover,
  );
});

it("fails when a cover cannot be written, though it still exists", async () => {
  const t = library();
  const { cover } = await withCover(t);
  const fs = await actualFs();
  vi.mocked(copyFile).mockImplementation(async (source, target, mode) => {
    if (String(source) === join(t.paths.coversDir, cover)) {
      throw fsError("ENOENT"); // the share is away for a moment
    }
    await fs.copyFile(source, target, mode);
  });
  await expect(t.backUp()).rejects.toThrow("ENOENT");
  expect(readdirSync(t.backupDir)).toEqual([]);
});

it("goes on when an old backup cannot be deleted, and deletes it later", async () => {
  const t = library(onlyToday);
  t.older("2026-12-19", "2026-12-20", "2026-12-21");
  const warn = quietWarnings();
  await failDeletingOnce((path) => /12-(19|20|21)\.partial$/.test(path));
  expect(await t.backUp()).toBe(join(t.backupDir, "2026-12-22"));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("not deleted"));
  const left = readdirSync(t.backupDir).sort();
  expect(left).toEqual([
    expect.stringMatching(/^\.2026-12-\d\d\.partial$/),
    "2026-12-22",
  ]);

  t.clock.advance(day);
  await t.backUp();
  expect(readdirSync(t.backupDir)).toEqual(["2026-12-23"]);
});

it("makes the backup when a leftover cannot be deleted", async () => {
  const t = library();
  mkdirSync(join(t.backupDir, ".2026-12-21.partial"));
  const warn = quietWarnings();
  await failDeletingOnce((path) => path.endsWith(".2026-12-21.partial"));
  expect(await t.backUp()).toBe(join(t.backupDir, "2026-12-22"));
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining("Old backup .2026-12-21.partial not deleted"),
  );
});

it("leaves alone a dated folder that it cannot read", async () => {
  const t = library(onlyToday);
  t.older("2019-07-14"); // someone else's
  const foreign = join(t.backupDir, "2019-07-14");
  chmodSync(foreign, 0o000);
  try {
    expect(await t.backUp()).toBe(join(t.backupDir, "2026-12-22"));
    expect(existsSync(foreign)).toBe(true);
  } finally {
    chmodSync(foreign, 0o700);
  }
});

it("copies no folders among the covers", async () => {
  const t = library();
  const { cover } = await withCover(t);
  mkdirSync(join(t.paths.coversDir, "@eaDir"));
  await t.backUp();
  const copied = readdirSync(join(t.backupDir, "2026-12-22", "covers"));
  expect(copied).toContain(cover);
  expect(copied).not.toContain("@eaDir");
});

it("copies a cover that is a symlink", async () => {
  const t = library();
  const { cover } = await withCover(t);
  const live = join(t.paths.coversDir, cover);
  const moved = join(tempDir("elsewhere"), cover);
  renameSync(live, moved);
  symlinkSync(moved, live);
  await t.backUp();
  expect(inDay(t, "2026-12-22", cover).size).toBe(statSync(moved).size);
});

it("copies a secret that only allows reading", async () => {
  const t = library();
  chmodSync(join(t.paths.dataDir, "auth-secret"), 0o400);
  expect(await t.backUp()).toBe(join(t.backupDir, "2026-12-22"));
});

it("logs a failure and tries again every hour", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const warn = quietWarnings();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  // Better Auth warns about a missing BASE_URL, which would count below.
  const t = library({ BASE_URL: "http://localhost" });
  rmSync(t.backupDir, { recursive: true }); // the share is away
  startBackups(t);
  await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
  expect(warn.mock.calls[0]?.[0]).toMatch(
    /^Backup failed, next try in an hour: /,
  );

  mkdirSync(t.backupDir);
  await vi.waitFor(() => {
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(log).toHaveBeenCalledWith(
      `Backup written to ${join(t.backupDir, "2026-12-22")}`,
    );
  });
});

it("reports why it failed even when cleaning up fails too", async () => {
  const t = library();
  vi.mocked(copyFile).mockRejectedValue(new Error("disk full"));
  await failDeletingOnce(
    (path) => path === t.paths.backupWorkDir && existsSync(path),
  );
  await expect(t.backUp()).rejects.toThrow("disk full");
  expect(readdirSync(t.backupDir)).toEqual([]);
});
