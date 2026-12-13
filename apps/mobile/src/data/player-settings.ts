import { eq } from "drizzle-orm";
import { type LocalDb, setting } from "./schema.ts";
import { dataChanged } from "./version.ts";

export type PlayerSettings = { rate: number };

/** The speeds the phone offers; the audio library plays no faster on iOS. */
export const rateRange = { min: 0.5, max: 2, step: 0.05 };

/** The offered speed nearest to `rate`. */
export function nearestRate(rate: number): number {
  const { min, max, step } = rateRange;
  const steps = Math.round((Math.min(max, Math.max(min, rate)) - min) / step);
  return Number((min + steps * step).toFixed(2));
}

const PLAYER = "player";
const defaultPlayerSettings: PlayerSettings = { rate: 1 };

function normalize(stored: Record<string, unknown>): PlayerSettings {
  const { rate } = stored;
  const offered =
    typeof rate === "number" && rate >= rateRange.min && rate <= rateRange.max;
  return { rate: offered ? nearestRate(rate) : defaultPlayerSettings.rate };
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
