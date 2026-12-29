import { eq, getTableColumns } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { InferRequestType, InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import {
  type LocalDb,
  meta,
  queuedChange,
  syncedTables,
  syncHash,
} from "./schema.ts";

type Api = ReturnType<typeof createApi>;
export type PullRequest = InferRequestType<
  Api["sync"]["pull"]["$post"]
>["json"];
export type PullResponse = InferResponseType<Api["sync"]["pull"]["$post"], 200>;

/** The sync format the local tables are made for. */
export const syncFormat = 10;
/** The oldest the app still takes: its books come without narrators. */
export const oldestSyncFormat = 8;
/** From here on a server keeps narrators. */
export const narratorsFormat = 9;

/** The newest format that the app and a server offering `formats` both know. */
export const sharedFormat = (formats: unknown[]) =>
  [syncFormat, narratorsFormat, oldestSyncFormat].find((format) =>
    formats.includes(format),
  );

// The lowest limit on bound parameters any SQLite build has.
const maxParameters = 999;

const isSynced = (name: string): name is keyof typeof syncedTables =>
  Object.hasOwn(syncedTables, name);

/**
 * The body of `POST /sync/pull`: the format and the hashes the copy holds. The
 * tables waiting changes write to are asked for whole: were only some of them
 * replaced, a change put back on top would find its row in one of the others,
 * change nothing, and stay half undone.
 */
export function pullRequest(db: LocalDb, format = syncFormat): PullRequest {
  const waitingOn = new Set<string>(
    db
      .select({ tables: queuedChange.tables })
      .from(queuedChange)
      .where(eq(queuedChange.state, "waiting"))
      .all()
      .flatMap((change) => change.tables),
  );
  const have = db
    .select()
    .from(syncHash)
    .all()
    .filter((row) => !waitingOn.has(row.tableName));
  return {
    format,
    have: Object.fromEntries(have.map((row) => [row.tableName, row.hash])),
  };
}

/**
 * Whether a pull has filled this copy since it was made or last emptied.
 * An empty library is only known to be empty after that. Every pull notes its
 * format in `meta`; signing out, and an app update that drops a table of the
 * copy, take the note away. The hashes are no proof: an app update forgets
 * them while the copy stays readable.
 */
export function hasLoaded(db: LocalDb) {
  return (
    db
      .select({ key: meta.key })
      .from(meta)
      .where(eq(meta.key, "format"))
      .get() !== undefined
  );
}

/**
 * Replaces every table that came with rows, in one transaction, and returns
 * their names. Tables and columns the app does not know are ignored; a known
 * column the response lacks is stored as null. Tells no subscribers: the
 * caller does once its own transaction, with the waiting changes put back on
 * top, is committed.
 */
export function applyPull(db: LocalDb, response: PullResponse) {
  if (sharedFormat([response.format]) === undefined) {
    throw new Error(
      `Expected sync format ${syncFormat}, got ${response.format}`,
    );
  }
  const changed = Object.entries(response.tables).flatMap(([name, table]) =>
    isSynced(name) && table.columns && table.rows
      ? [{ name, hash: table.hash, columns: table.columns, rows: table.rows }]
      : [],
  );
  if (changed.length === 0) return [];

  db.transaction((tx) => {
    for (const { name, hash, columns, rows } of changed) {
      const target: SQLiteTable = syncedTables[name];
      const sources = Object.keys(getTableColumns(target)).map(
        (key) => [key, columns.indexOf(key)] as const,
      );
      const records = rows.map((row) =>
        Object.fromEntries(
          sources.map(([key, i]) => [key, i < 0 ? null : row[i]]),
        ),
      );
      tx.delete(target).run();
      const perInsert = Math.floor(maxParameters / sources.length);
      for (let start = 0; start < records.length; start += perInsert) {
        tx.insert(target)
          .values(records.slice(start, start + perInsert))
          .run();
      }
      tx.insert(syncHash)
        .values({ tableName: name, hash })
        .onConflictDoUpdate({ target: syncHash.tableName, set: { hash } })
        .run();
    }
    const format = String(response.format);
    tx.insert(meta)
      .values({ key: "format", value: format })
      .onConflictDoUpdate({ target: meta.key, set: { value: format } })
      .run();
  });
  return changed.map(({ name }) => name);
}
