import { eq } from "drizzle-orm";
import { type LocalDb, setting } from "./schema.ts";
import { listMembers } from "./statistics.ts";
import { dataChanged } from "./version.ts";

const key = "hasHousehold";

/**
 * Whether the household has more than one member: from the members once they
 * have arrived, else the value remembered from the last run, else null (not
 * known yet).
 */
export function hasHousehold(db: LocalDb): boolean | null {
  const members = listMembers(db).items.length;
  if (members > 0) return members > 1;
  const remembered = db
    .select({ value: setting.value })
    .from(setting)
    .where(eq(setting.key, key))
    .get();
  return remembered ? remembered.value === "1" : null;
}

/** Keeps `value` for the next start; does nothing when it is already kept. */
export function rememberHousehold(db: LocalDb, value: boolean) {
  const kept = value ? "1" : "0";
  const current = db
    .select({ value: setting.value })
    .from(setting)
    .where(eq(setting.key, key))
    .get();
  if (current?.value === kept) return;
  db.insert(setting)
    .values({ key, value: kept })
    .onConflictDoUpdate({ target: setting.key, set: { value: kept } })
    .run();
  dataChanged();
}
