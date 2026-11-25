import { useMemo, useSyncExternalStore } from "react";
import type { LocalDb } from "./data/schema.ts";
import { getVersion, subscribe } from "./data/version.ts";
import { localDb } from "./local-db.ts";

/**
 * Runs a query on the phone's copy, and again whenever the copy changes or
 * `query` is another function. Components compiled by the React Compiler keep
 * an inline `query` the same function while the values it uses stay the same,
 * so a large list is not read again on every render.
 */
export function useLocalData<T>(query: (db: LocalDb) => T): T {
  // The React Compiler would keep the result for as long as `query` stays
  // the same function, since it cannot see the copy change.
  "use no memo";
  const version = useSyncExternalStore(subscribe, getVersion);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the version stands for the copy the query reads
  return useMemo(() => query(localDb), [query, version]);
}
