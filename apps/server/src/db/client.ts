import { join } from "node:path";
import { fold } from "@hootshelf/core";
import Database from "better-sqlite3";
import { count, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { migrationsFolder } from "../config.ts";
import { refoldBooks } from "../features/books/fold.ts";
import { indexTranscripts } from "../features/transcripts/store.ts";
import * as schema from "./schema.ts";
import { updateDatabase } from "./update.ts";

export function openDatabase(dataDir: string, migrations = migrationsFolder) {
  const sqlite = new Database(join(dataDir, "library.db"));
  sqlite.pragma("journal_mode = WAL");
  // With NORMAL, the default here, a power cut can lose the latest commits. A
  // change of stored files relies on its entry (`recordPending`) being on the
  // disk before the first file moves.
  sqlite.pragma("synchronous = FULL");
  // Waits for a lock another connection holds, such as `sqlite3 .backup`,
  // instead of failing at once with SQLITE_BUSY.
  sqlite.pragma("busy_timeout = 5000");
  // SQLite folds case only for A to Z, so queries that must order or compare by
  // the same folded text as the stored `folded_*` columns call `fold` itself.
  sqlite.function("fold", { deterministic: true }, (text) =>
    typeof text === "string" ? fold(text) : null,
  );
  const db = drizzle({ client: sqlite, schema });
  // A migration that rebuilds a table drops the old one, which foreign keys
  // block as soon as other rows refer to it. SQLite ignores this pragma inside
  // the migrator's transaction, so it is switched off around the whole run.
  sqlite.pragma("foreign_keys = OFF");
  updateDatabase(db, migrations);
  sqlite.pragma("foreign_keys = ON");
  // Tests build databases of the past with fewer migrations, which lack the
  // folded columns.
  if (migrations === migrationsFolder) {
    refoldBooks(db);
    indexTranscripts(db);
  }
  return db;
}

export type Db = ReturnType<typeof openDatabase>;

/** Accepts either the database or an active transaction. */
export type DbOrTx = Pick<
  Db,
  "select" | "insert" | "update" | "delete" | "run"
>;

/** Synchronous row count for better-sqlite3 (Drizzle's `$count` is async). */
export function countRows(
  db: Pick<Db, "select">,
  table: SQLiteTable,
  where?: SQL,
) {
  return db.select({ n: count() }).from(table).where(where).get()?.n ?? 0;
}
