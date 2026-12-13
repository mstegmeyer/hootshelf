import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { demoCacheFolder, type Paths } from "../../config.ts";

export const demoMarker = ".hootshelf-demo";

type Folders = Pick<Paths, "dataDir" | "ebookDir" | "audiobookDir">;

/**
 * Empties the three folders and marks them as the demo's. A folder that holds
 * anything without the marker is a real library, so nothing is touched then.
 */
export function resetForDemo({
  dataDir,
  ebookDir,
  audiobookDir,
}: Folders): void {
  for (const dir of [dataDir, ebookDir, audiobookDir]) refuseUnmarked(dir);
  empty(dataDir, [demoMarker, demoCacheFolder]);
  empty(ebookDir, [demoMarker]);
  empty(audiobookDir, [demoMarker]);
  for (const dir of [dataDir, ebookDir, audiobookDir]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, demoMarker), "");
  }
}

/**
 * A start without DEMO=on ends the folders' time as the demo's, so a library
 * that grew there later is never mistaken for one the demo may empty.
 */
export function forgetDemo({ dataDir, ebookDir, audiobookDir }: Folders): void {
  for (const dir of [dataDir, ebookDir, audiobookDir]) {
    rmSync(join(dir, demoMarker), { force: true });
  }
}

function refuseUnmarked(dir: string): void {
  if (!existsSync(dir)) return;
  const entries = readdirSync(dir);
  if (entries.length === 0 || entries.includes(demoMarker)) return;
  throw new Error(
    `Refusing to start in demo mode: ${dir} holds data that the demo did not create. DEMO=on empties DATA_DIR, EBOOK_DIR and AUDIOBOOK_DIR on every start.`,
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
