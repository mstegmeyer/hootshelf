// The driver entry, not "drizzle-orm/expo-sqlite": that one also re-exports
// useLiveQuery, whose import of expo-sqlite cannot resolve from inside
// drizzle-orm because the override in pnpm-workspace.yaml drops that peer.
import { drizzle } from "drizzle-orm/expo-sqlite/driver";
import { openDatabaseSync } from "expo-sqlite";

export const localDb = drizzle(openDatabaseSync("hootshelf.db"));
