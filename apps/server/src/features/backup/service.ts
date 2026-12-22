import {
  copyFile,
  link,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { join } from "node:path";
import { dayIn } from "@hootshelf/core";
import { fsErrorCode } from "../../api/errors.ts";
import type { BackupKeep } from "../../config.ts";
import type { Deps } from "../../deps.ts";
import { backupsToKeep } from "./keep.ts";

export type BackupDeps = Pick<Deps, "config" | "paths" | "clock" | "db">;

const databaseName = "library.db";
const secretName = "auth-secret";
const checkEveryMs = 60 * 60 * 1000;

/** Writes today's backup and returns its folder, or null when none was due. */
export async function backUpIfDue(deps: BackupDeps): Promise<string | null> {
  const { backupDir } = deps.paths;
  if (!backupDir || deps.config.demo) return null;
  const today = dayIn(deps.clock.now());
  const folder = join(backupDir, today);
  if (await isBackup(folder)) return null;

  await writeBackup(deps, backupDir, today);
  await prune(backupDir, today, deps.config.backupKeep);
  return folder;
}

/** Checks now, then an hour after each check has ended, so two never overlap. */
export function startBackups(deps: BackupDeps): void {
  void backUpIfDue(deps)
    .then(
      (folder) => folder && console.log(`Backup written to ${folder}`),
      (error) => console.warn(`Backup failed, next try in an hour: ${error}`),
    )
    .finally(() => setTimeout(() => startBackups(deps), checkEveryMs));
}

/** The folder gets the day as its name only once everything is in it. */
async function writeBackup(deps: BackupDeps, backupDir: string, today: string) {
  const { backupWorkDir } = deps.paths;
  const partial = partialFolder(backupDir, today);
  await removeLeftovers(backupDir, backupWorkDir);
  try {
    const liveCopy = await copyLiveDatabase(deps.db, backupWorkDir);
    await mkdir(partial, { mode: 0o700 });
    await copyDurably(liveCopy, join(partial, databaseName));
    const secret = join(deps.paths.dataDir, secretName);
    await unlessGone(secret, copyDurably(secret, join(partial, secretName)));
    await copyCovers(deps.paths.coversDir, backupDir, join(partial, "covers"));
    await rename(partial, join(backupDir, today));
  } finally {
    // The next run removes what stays, and the error that led here matters more.
    await removeFolder(backupWorkDir).catch(() => {});
    await removeFolder(partial).catch(() => {});
  }
}

async function removeLeftovers(backupDir: string, backupWorkDir: string) {
  await removeFolder(backupWorkDir);
  for (const name of await folderNames(backupDir)) {
    if (!isPartialName(name)) continue;
    await warnIfNotDeleted(name, removeFolder(join(backupDir, name)));
  }
}

/**
 * SQLite locks and writes page by page, which a network share does badly, so
 * the running database is copied inside the data folder first.
 */
async function copyLiveDatabase(db: BackupDeps["db"], workDir: string) {
  const file = join(workDir, databaseName);
  await mkdir(workDir);
  const { $client: sqlite } = db;
  await sqlite.backup(file);
  return file;
}

async function copyDurably(source: string, target: string) {
  await copyFile(source, target);
  const handle = await open(target, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function copyCovers(
  coversDir: string,
  backupDir: string,
  target: string,
) {
  await mkdir(target);
  const names = (await unlessGone(coversDir, fileNames(coversDir))) ?? [];
  const [newest] = (await backupDays(backupDir)).sort().reverse();
  for (const name of names) {
    const live = join(coversDir, name);
    const previous = newest && join(backupDir, newest, "covers", name);
    await unlessGone(live, copyCover(live, previous, join(target, name)));
  }
}

/**
 * Links the file of the last backup to save space. A size that differs means
 * that backup caught the cover while it was being written.
 */
async function copyCover(
  live: string,
  previous: string | undefined,
  target: string,
) {
  const { size } = await stat(live);
  if (previous && (await linkIfSameSize(previous, size, target))) return;
  await copyFile(live, target);
}

async function linkIfSameSize(file: string, size: number, target: string) {
  try {
    if ((await stat(file)).size !== size) return false;
    await link(file, target);
    return true;
  } catch {
    // Many network shares cannot link, which is no reason to have no backup.
    return false;
  }
}

async function prune(backupDir: string, today: string, keep: BackupKeep) {
  const days = await backupDays(backupDir);
  const kept = backupsToKeep(days, keep).add(today);
  for (const day of days) {
    if (!kept.has(day)) {
      await warnIfNotDeleted(day, deleteBackup(backupDir, day));
    }
  }
}

/**
 * Renamed first: a deletion cut short then leaves a leftover that the next run
 * removes, not a dated folder without a database, which none would.
 */
async function deleteBackup(backupDir: string, day: string) {
  const partial = partialFolder(backupDir, day);
  await rename(join(backupDir, day), partial);
  await removeFolder(partial);
}

/** A folder that cannot be deleted is no reason to have no backup. */
async function warnIfNotDeleted(name: string, deletion: Promise<void>) {
  try {
    await deletion;
  } catch (error) {
    console.warn(`Old backup ${name} not deleted: ${error}`);
  }
}

/** The days that have a backup; anything else in the folder is not ours. */
async function backupDays(backupDir: string) {
  const days: string[] = [];
  for (const name of await folderNames(backupDir)) {
    if (isDay(name) && (await isBackup(join(backupDir, name)))) {
      days.push(name);
    }
  }
  return days;
}

/** A folder that cannot be checked, such as someone else's, is not ours. */
const isBackup = (folder: string) =>
  stat(join(folder, databaseName)).then(
    (database) => database.isFile(),
    () => false,
  );

const partialFolder = (backupDir: string, day: string) =>
  join(backupDir, `.${day}.partial`);

/** Whether `name` is a real date: `2026-13-01` and `2026-02-30` are none. */
function isDay(name: string) {
  const ms = Date.parse(name);
  return !Number.isNaN(ms) && dayIn(ms) === name;
}

function isPartialName(name: string) {
  const day = /^\.(.+)\.partial$/.exec(name)?.[1];
  return day !== undefined && isDay(day);
}

async function folderNames(dir: string) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

async function fileNames(dir: string) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => entry.name);
}

const removeFolder = (folder: string) =>
  rm(folder, { recursive: true, force: true });

/**
 * For a source that need not exist, or that may be removed meanwhile. A missing
 * target fails too with ENOENT, and must not pass as a complete backup.
 */
async function unlessGone<T>(
  source: string,
  work: Promise<T>,
): Promise<T | undefined> {
  try {
    return await work;
  } catch (error) {
    if (fsErrorCode(error) !== "ENOENT" || (await exists(source))) throw error;
  }
}

async function exists(path: string) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (fsErrorCode(error) === "ENOENT") return false;
    throw error;
  }
}
