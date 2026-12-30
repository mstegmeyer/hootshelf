// The driver entry, not "drizzle-orm/expo-sqlite": that one also re-exports
// useLiveQuery, whose import of expo-sqlite cannot resolve from inside
// drizzle-orm because the override in pnpm-workspace.yaml drops that peer.
import { drizzle } from "drizzle-orm/expo-sqlite/driver";
import { openDatabaseSync } from "expo-sqlite";
import { isNewDatabase, prepareLocalDb } from "./data/schema.ts";
import { withStatementCache } from "./statement-cache.ts";

export const localDb = drizzle(
  withStatementCache(openDatabaseSync("hootshelf.db")),
);

/** This launch created the database: the app was just installed. */
export const databaseIsNew = isNewDatabase(localDb);

prepareLocalDb(localDb);
