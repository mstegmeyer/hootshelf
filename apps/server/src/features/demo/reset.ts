import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export const demoMarker = ".hootshelf-demo";
export const coverCacheFolder = "demo-cache";

type Folders = { dataDir: string; libraryDir: string };

/**
 * Empties both folders and marks them as the demo's. A folder that holds
 * anything without the marker is a real library, so nothing is touched then.
 */
export function resetForDemo({ dataDir, libraryDir }: Folders): void {
  for (const dir of [dataDir, libraryDir]) refuseUnmarked(dir);
  empty(dataDir, [demoMarker, coverCacheFolder]);
  empty(libraryDir, [demoMarker]);
  for (const dir of [dataDir, libraryDir]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, demoMarker), "");
  }
}

/**
 * A start without DEMO=on ends the folders' time as the demo's, so a library
 * that grew there later is never mistaken for one the demo may empty.
 */
export function forgetDemo({ dataDir, libraryDir }: Folders): void {
  for (const dir of [dataDir, libraryDir]) {
    rmSync(join(dir, demoMarker), { force: true });
  }
}

function refuseUnmarked(dir: string): void {
  if (!existsSync(dir)) return;
  const entries = readdirSync(dir);
  if (entries.length === 0 || entries.includes(demoMarker)) return;
  throw new Error(
    `Refusing to start in demo mode: ${dir} holds data that the demo did not create. DEMO=on empties DATA_DIR and LIBRARY_DIR on every start.`,
  );
}

function empty(dir: string, keep: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (!keep.includes(entry)) {
      rmSync(join(dir, entry), { recursive: true, force: true });
    }
  }
}
