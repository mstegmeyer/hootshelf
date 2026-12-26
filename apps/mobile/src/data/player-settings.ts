import {
  mergePlayerSettings,
  nearestRate,
  type PlayerSettings,
  playerSettingKeys,
  playerSettingsOf,
  type StampedSettings,
} from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { createApi } from "./api.ts";
import { createRunSlots } from "./run-slot.ts";
import { type LocalDb, setting } from "./schema.ts";
import { reach, type Server, syncState, wipeCount } from "./sync.ts";
import { dataChanged } from "./version.ts";

const PLAYER = "player";

type Stored = {
  settings: StampedSettings;
  /** How far the server's clock is ahead of this one, in milliseconds. */
  offset: number;
};

function read(db: LocalDb): Stored {
  const row = db.select().from(setting).where(eq(setting.key, PLAYER)).get();
  try {
    const stored = JSON.parse(row?.value ?? "null");
    if (stored?.settings) return stored;
    // Before the server kept them, the phone kept only a speed. It is as old
    // as can be, so that any change somebody made wins over it.
    if (typeof stored?.rate === "number" && stored.rate !== 1) {
      const rate = { value: nearestRate(stored.rate), changedAt: 0 };
      return { settings: { rate }, offset: 0 };
    }
  } catch {}
  return { settings: {}, offset: 0 };
}

function store(db: LocalDb, next: Stored) {
  const value = JSON.stringify(next);
  db.insert(setting)
    .values({ key: PLAYER, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
}

/** The person's player settings, for all audiobooks. */
export const playerSettings = (db: LocalDb): PlayerSettings =>
  playerSettingsOf(read(db).settings);

/** Keeps a change for the next exchange and tells subscribers. */
export function savePlayerSettings(
  db: LocalDb,
  values: Partial<PlayerSettings>,
) {
  const { settings, offset } = read(db);
  const changedAt = Date.now() + offset;
  const changes = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, { value, changedAt }]),
  );
  store(db, { settings: { ...settings, ...changes }, offset });
  dataChanged();
}

/**
 * Takes over what the server stores, except where this phone's is later, and
 * returns those later ones.
 */
function receive(db: LocalDb, theirs: StampedSettings, offset: number) {
  const { settings: own } = read(db);
  const settings = mergePlayerSettings(own, theirs);
  for (const key of playerSettingKeys) {
    // The server's stamp for the same value, which it may have moved back.
    if (theirs[key] && theirs[key].value === own[key]?.value) {
      Object.assign(settings, { [key]: theirs[key] });
    }
  }
  store(db, { settings, offset });
  const changed = playerSettingKeys.some(
    (key) => settings[key]?.value !== own[key]?.value,
  );
  if (changed) dataChanged();
  const later = playerSettingKeys.filter((key) => {
    const mine = settings[key];
    const known = theirs[key];
    return mine && (!known || mine.changedAt > known.changedAt);
  });
  return Object.fromEntries(
    later.map((key) => [key, settings[key]]),
  ) as StampedSettings;
}

async function runOnce(db: LocalDb, server: Server) {
  if (!syncState(db).playerSettings) return;
  const wipes = wipeCount(db);
  const exchange = async (changes?: StampedSettings) => {
    const answer = await reach(server, async (fetchLimited) => {
      const { account } = createApi(server.baseUrl, server.token, fetchLimited);
      const route = account["player-settings"];
      const res = changes
        ? await route.$patch({ json: changes })
        : await route.$get();
      return res.ok ? await res.json() : undefined;
    });
    if (!answer || wipeCount(db) !== wipes) return {};
    return receive(db, answer.settings, answer.serverTime - Date.now());
  };
  const later = await exchange();
  if (Object.keys(later).length > 0) await exchange(later);
}

const runs = createRunSlots<LocalDb, Server, void>({
  run: runOnce,
  wipes: wipeCount,
  stopped: undefined,
});

/** Exchanges the settings with a server that stores them; runs never overlap. */
export const syncPlayerSettings = (db: LocalDb, server: Server) =>
  runs.request(db, server);
