import { eq } from "drizzle-orm";
import { type LocalDb, setting } from "./schema.ts";
import { dataChanged } from "./version.ts";

export type PlayerSettings = { rate: number };

export const rates = [0.75, 1, 1.25, 1.5, 1.75, 2];

const PLAYER = "player";
const defaultPlayerSettings: PlayerSettings = { rate: 1 };

function normalize(stored: Record<string, unknown>): PlayerSettings {
  const rate = rates.find((known) => known === stored.rate);
  return { rate: rate ?? defaultPlayerSettings.rate };
}

/** This device's player settings, for all audiobooks. */
export function playerSettings(db: LocalDb): PlayerSettings {
  const row = db.select().from(setting).where(eq(setting.key, PLAYER)).get();
  if (!row) return defaultPlayerSettings;
  try {
    const stored: unknown = JSON.parse(row.value);
    if (typeof stored !== "object" || stored === null) {
      return defaultPlayerSettings;
    }
    return normalize(stored as Record<string, unknown>);
  } catch {
    return defaultPlayerSettings;
  }
}

/** Merges a change into the settings and tells subscribers. */
export function savePlayerSettings(
  db: LocalDb,
  change: Partial<PlayerSettings>,
) {
  const value = JSON.stringify(normalize({ ...playerSettings(db), ...change }));
  db.insert(setting)
    .values({ key: PLAYER, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
  dataChanged();
}
