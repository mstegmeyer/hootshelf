import { sleepRange, typedSleepMinutes } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { type LocalDb, setting } from "./schema.ts";
import { dataChanged } from "./version.ts";

const SLEEP_MINUTES = "player.sleepMinutes";

/** The minutes the person last set for the sleep timer on this device. */
export function ownSleepMinutes(db: LocalDb): number {
  const row = db
    .select()
    .from(setting)
    .where(eq(setting.key, SLEEP_MINUTES))
    .get();
  return typedSleepMinutes(row?.value ?? "") ?? sleepRange.first;
}

export function saveOwnSleepMinutes(db: LocalDb, minutes: number) {
  const value = String(minutes);
  db.insert(setting)
    .values({ key: SLEEP_MINUTES, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
  dataChanged();
}
