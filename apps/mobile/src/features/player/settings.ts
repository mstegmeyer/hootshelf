import type { PlayerSettings } from "@hootshelf/core";
import { savePlayerSettings } from "../../data/player-settings.ts";
import { localDb } from "../../local-db.ts";
import { refresh } from "../sync/refresh.ts";

/** A dragged slider changes a setting many times over; only where it rests is sent. */
const restMs = 500;

let resting: ReturnType<typeof setTimeout> | undefined;

/** Changes the person's player settings, which the open player follows at once. */
export function changePlayerSettings(values: Partial<PlayerSettings>) {
  savePlayerSettings(localDb, values);
  clearTimeout(resting);
  resting = setTimeout(() => void refresh(), restMs);
}
