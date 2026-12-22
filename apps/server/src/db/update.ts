import {
  chmodSync,
  closeSync,
  fsyncSync,
  openSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { Db } from "./client.ts";

type Sqlite = Db["$client"];

/** The library as it was before the last update that changed the database. */
const copyName = "library.before-update.db";

/**
 * Runs the migrations the database lacks. They are committed before their
 * result can be checked, so a library is copied first, and the copy is put
 * back when an update fails: the previous version then starts as before.
 */
export function updateDatabase(db: Db, migrationsFolder: string) {
  const sqlite = db.$client;
  const applied = lastApplied(sqlite);
  const pending = readMigrationFiles({ migrationsFolder }).some(
    ({ folderMillis }) => applied === null || folderMillis > applied,
  );
  const brokenBefore = brokenReferences(sqlite);
  if (!pending) {
    if (brokenBefore.size > 0) {
      console.warn(
        `The database refers to rows that are missing, in ${list(brokenBefore)}`,
      );
    }
    return;
  }

  const copy = applied === null ? null : writeCopy(sqlite);
  try {
    migrate(db, { migrationsFolder });
    // References that were broken already are no reason to refuse every update.
    const broken = new Map(
      [...brokenReferences(sqlite)].filter(
        ([table, count]) => count > (brokenBefore.get(table) ?? 0),
      ),
    );
    if (broken.size > 0) {
      throw new Error(
        `A migration left references to missing rows, in ${list(broken)}`,
      );
    }
  } catch (error) {
    sqlite.close();
    if (!copy) throw error;
    putBack(copy, sqlite.name);
    throw new Error(
      `The database could not be updated: ${error}\nThe copy from before the update, ${copy}, is ${sqlite.name} again, so the previous version starts as before.`,
      { cause: error },
    );
  }
}

/** The time of the newest migration the database has; null in a new one. */
function lastApplied(sqlite: Sqlite) {
  const table = "__drizzle_migrations";
  const isNew = !sqlite
    .prepare("select 1 from sqlite_master where name = ?")
    .get(table);
  if (isNew) return null;
  return sqlite
    .prepare<[], number | null>(`select max(created_at) from ${table}`)
    .pluck()
    .get() as number | null;
}

/** How many references to missing rows each table holds. */
function brokenReferences(sqlite: Sqlite) {
  const rows = sqlite
    .prepare(
      `select "table", count(*) from pragma_foreign_key_check group by "table"`,
    )
    .raw()
    .all() as [string, number][];
  return new Map(rows);
}

const list = (broken: Map<string, number>) =>
  [...broken].map(([table, count]) => `${table} (${count})`).join(", ");

/** Has its name only once it is complete, and replaces an older one only then. */
function writeCopy(sqlite: Sqlite) {
  const copy = join(dirname(sqlite.name), copyName);
  const partial = `${copy}.tmp`;
  try {
    rmSync(partial, { force: true });
    sqlite.prepare("vacuum into ?").run(partial);
    chmodSync(partial, statSync(sqlite.name).mode);
    flush(partial);
    renameSync(partial, copy);
  } catch (error) {
    rmSync(partial, { force: true });
    sqlite.close();
    throw new Error(
      `The database was not updated, because a copy of it could not be written to ${copy}: ${error}`,
      { cause: error },
    );
  }
  return copy;
}

/** SQLite leaves this out for a copy, which may become the only library. */
function flush(file: string) {
  const handle = openSync(file, "r+");
  try {
    fsyncSync(handle);
  } finally {
    closeSync(handle);
  }
}

/** Moves the copy, which works on a full disk too. Needs the database closed. */
function putBack(copy: string, database: string) {
  // SQLite would replay the failed update's log into the copy.
  for (const suffix of ["-wal", "-shm"]) {
    rmSync(`${database}${suffix}`, { force: true });
  }
  renameSync(copy, database);
}
