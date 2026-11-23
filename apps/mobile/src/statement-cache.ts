import type { SQLiteDatabase, SQLiteStatement } from "expo-sqlite";

/**
 * Hands drizzle one native statement per SQL string. drizzle-orm 0.45's
 * expo-sqlite session prepares a statement for every query and never
 * finalizes it, and expo-sqlite keeps each one alive until the database
 * closes. expo-sqlite resets and clears bindings before every run, so a
 * statement can be reused as long as calls do not interleave, which the
 * synchronous driver guarantees.
 */
export function withStatementCache(db: SQLiteDatabase): SQLiteDatabase {
  const cache = new Map<string, SQLiteStatement>();
  const finalizeAll = () => {
    for (const statement of cache.values()) {
      try {
        statement.finalizeSync();
      } catch {
        // Already finalized by the database closing.
      }
    }
    cache.clear();
  };

  return new Proxy(db, {
    get(target, prop) {
      if (prop === "prepareSync") {
        return (source: string) => {
          let statement = cache.get(source);
          if (!statement) {
            statement = target.prepareSync(source);
            cache.set(source, statement);
          }
          return statement;
        };
      }
      if (prop === "closeSync") {
        return () => {
          finalizeAll();
          target.closeSync();
        };
      }
      if (prop === "closeAsync") {
        return async () => {
          finalizeAll();
          await target.closeAsync();
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
