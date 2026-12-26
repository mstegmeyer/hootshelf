import {
  mergePlayerSettings,
  nearestRate,
  type PlayerSettingKey,
  type PlayerSettings,
  playerSettingKeys,
  playerSettingsOf,
  type StampedSettings,
} from "@hootshelf/core";

/** The last known settings, so that the player does not wait for the server. */
export const settingsKey = "player.settings";
/** The speed this browser kept before the server did. */
const rateKey = "player.rate";

export type ServerSettings = {
  settings: StampedSettings;
  /** How far the server's clock is ahead of this one, in milliseconds. */
  offset: number;
};

type Deps = {
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  now(): number;
  send(changes: StampedSettings): void;
};

export function createPlayerSettings({ storage, now, send }: Deps) {
  const listeners = new Set<() => void>();
  let read: { raw: string; settings: PlayerSettings } | null = null;

  const stored = (): ServerSettings => {
    let known: ServerSettings = { settings: {}, offset: 0 };
    try {
      const parsed = JSON.parse(storage.getItem(settingsKey) ?? "null");
      if (parsed?.settings) known = parsed;
    } catch {}
    const rate = Number(storage.getItem(rateKey));
    if (!rate || rate === 1 || known.settings.rate) return known;
    // As old as can be, so that any change somebody made wins over it.
    const before = { value: nearestRate(rate), changedAt: 0 };
    return { ...known, settings: { ...known.settings, rate: before } };
  };

  const store = (next: ServerSettings) => {
    storage.setItem(settingsKey, JSON.stringify(next));
    storage.removeItem(rateKey);
    for (const listener of listeners) listener();
  };

  /** What applies now; the same object until something changes. */
  const get = () => {
    const raw = `${storage.getItem(settingsKey)}|${storage.getItem(rateKey)}`;
    if (read?.raw !== raw) {
      read = { raw, settings: playerSettingsOf(stored().settings) };
    }
    return read.settings;
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const change = (values: Partial<PlayerSettings>) => {
    const { settings, offset } = stored();
    const changedAt = Math.round(now() + offset);
    const changes = Object.fromEntries(
      Object.entries(values).map(([key, value]) => [key, { value, changedAt }]),
    ) as StampedSettings;
    store({ settings: { ...settings, ...changes }, offset });
    send(changes);
  };

  /** Takes over what the server stores, except where this browser's is later. */
  const receive = (server: ServerSettings) => {
    const local = stored().settings;
    const settings = mergePlayerSettings(local, server.settings);
    for (const key of playerSettingKeys) {
      const theirs = server.settings[key];
      // The server's stamp for the same value, which it may have moved back.
      if (theirs && theirs.value === local[key]?.value) {
        Object.assign(settings, { [key]: theirs });
      }
    }
    store({ settings, offset: server.offset });
  };

  /** As `receive`, and sends what the server lacks, such as a change made offline. */
  const sync = (server: ServerSettings) => {
    receive(server);
    const later = (key: PlayerSettingKey) => {
      const own = stored().settings[key];
      const theirs = server.settings[key];
      return own && (!theirs || own.changedAt > theirs.changedAt);
    };
    const unsent = playerSettingKeys.filter(later);
    if (unsent.length === 0) return;
    const { settings } = stored();
    send(
      Object.fromEntries(
        unsent.map((key) => [key, settings[key]]),
      ) as StampedSettings,
    );
  };

  return { get, subscribe, change, receive, sync };
}

export type PlayerSettingsStore = ReturnType<typeof createPlayerSettings>;
