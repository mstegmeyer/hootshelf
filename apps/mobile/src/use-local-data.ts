import { useSyncExternalStore } from "react";
import type { LocalDb } from "./data/schema.ts";
import { getVersion, subscribe } from "./data/version.ts";
import { localDb } from "./local-db.ts";

/** Runs a query on the phone's copy, and again whenever the copy changes. */
export function useLocalData<T>(query: (db: LocalDb) => T): T {
  // The React Compiler would keep the result for as long as `query` stays
  // the same function, since it cannot see the copy change.
  "use no memo";
  useSyncExternalStore(subscribe, getVersion);
  return query(localDb);
}
