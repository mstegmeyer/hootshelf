/** What a person sets for the audiobook player, the same on all their devices. */
export type PlayerSettings = {
  rate: number;
  /** How far the buttons go back and forward, in seconds. */
  skipBack: number;
  skipForward: number;
  /** Go back a little when playing again after a pause. */
  rewind: boolean;
  /** Shake the phone to restart the sleep timer. */
  shake: boolean;
};

export type PlayerSettingKey = keyof PlayerSettings;

/** Each setting with when the person made it, in milliseconds. */
export type StampedSettings = {
  [K in PlayerSettingKey]?: { value: PlayerSettings[K]; changedAt: number };
};

/** The audio library plays no faster on iOS. */
export const rateRange = { min: 0.5, max: 2, step: 0.05 };

export const skipLengths = [10, 15, 30, 45, 60];

export const defaultPlayerSettings: PlayerSettings = {
  rate: 1,
  skipBack: 15,
  skipForward: 30,
  rewind: true,
  shake: false,
};

export const playerSettingKeys = Object.keys(
  defaultPlayerSettings,
) as PlayerSettingKey[];

/** The offered speed nearest to `rate`. */
export function nearestRate(rate: number): number {
  const { min, max, step } = rateRange;
  const steps = Math.round((Math.min(max, Math.max(min, rate)) - min) / step);
  return Number((min + steps * step).toFixed(2));
}

export function isPlayerSetting(key: PlayerSettingKey, value: unknown) {
  switch (key) {
    case "rate":
      return typeof value === "number" && nearestRate(value) === value;
    case "skipBack":
    case "skipForward":
      return skipLengths.includes(value as number);
    default:
      return typeof value === "boolean";
  }
}

/**
 * `stored` with those of `changes` that are later, each setting by itself.
 * Settings and values unknown here are left out.
 */
export function mergePlayerSettings(
  stored: StampedSettings,
  changes: StampedSettings,
): StampedSettings {
  const merged: Record<string, unknown> = { ...stored };
  for (const key of playerSettingKeys) {
    const change = changes[key];
    if (!change || !isPlayerSetting(key, change.value)) continue;
    const before = stored[key];
    if (!before || change.changedAt > before.changedAt) merged[key] = change;
  }
  return merged as StampedSettings;
}

/** What applies: the stored values, and the default for the others. */
export function playerSettingsOf(stored: StampedSettings): PlayerSettings {
  return Object.fromEntries(
    playerSettingKeys.map((key) => {
      const value = stored[key]?.value;
      return [
        key,
        isPlayerSetting(key, value) ? value : defaultPlayerSettings[key],
      ];
    }),
  ) as PlayerSettings;
}
