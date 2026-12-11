import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import {
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from "drizzle-kit/api";
import { afterEach, expect, it } from "vitest";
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
      `select name, sql from sqlite_master where type = 'table'
         and name not like 'sqlite_%' and name != '__drizzle_migrations'
         order by name`,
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
