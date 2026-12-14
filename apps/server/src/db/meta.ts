import { eq } from "drizzle-orm";
import type { Db } from "./client.ts";
import { meta } from "./schema.ts";

type MetaStore = Pick<Db, "select" | "insert">;

export function getMeta(db: MetaStore, key: string): string | undefined {
  return db
    .select({ value: meta.value })
    .from(meta)
    .where(eq(meta.key, key))
    .get()?.value;
}

export function setMeta(db: MetaStore, key: string, value: string): void {
  db.insert(meta)
    .values({ key, value })
    .onConflictDoUpdate({ target: meta.key, set: { value } })
    .run();
}

export function deleteMeta(db: Pick<Db, "delete">, key: string): void {
  db.delete(meta).where(eq(meta.key, key)).run();
}

/** Every entry whose key starts with `prefix`, in key order. */
export function metaWithPrefix(
  db: Pick<Db, "select">,
  prefix: string,
): { key: string; value: string }[] {
  return db
    .select()
    .from(meta)
    .orderBy(meta.key)
    .all()
    .filter((entry) => entry.key.startsWith(prefix));
}
