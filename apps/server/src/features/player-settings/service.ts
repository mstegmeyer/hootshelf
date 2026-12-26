import {
  mergePlayerSettings,
  playerSettingKeys,
  type StampedSettings,
} from "@hootshelf/core";
import { eq } from "drizzle-orm";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { playerSettings } from "../../db/schema.ts";

export function readPlayerSettings(
  db: Pick<Db, "select">,
  userId: string,
): StampedSettings {
  return (
    db
      .select({ settings: playerSettings.settings })
      .from(playerSettings)
      .where(eq(playerSettings.userId, userId))
      .get()?.settings ?? {}
  );
}

export function changePlayerSettings(
  db: Db,
  userId: string,
  changes: StampedSettings,
  clock: Clock,
): StampedSettings {
  const now = clock.now();
  // A device with a wrong clock must not win against every later change.
  const notLater = { ...changes };
  for (const key of playerSettingKeys) {
    const change = notLater[key];
    if (change && change.changedAt > now) {
      Object.assign(notLater, { [key]: { ...change, changedAt: now } });
    }
  }
  return db.transaction((tx) => {
    const settings = mergePlayerSettings(
      readPlayerSettings(tx, userId),
      notLater,
    );
    tx.insert(playerSettings)
      .values({ userId, settings })
      .onConflictDoUpdate({
        target: playerSettings.userId,
        set: { settings },
      })
      .run();
    return settings;
  });
}
