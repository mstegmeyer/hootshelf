import { isNotNull } from "drizzle-orm";
import { Directory, File, Paths } from "expo-file-system";
import { getNetworkStateAsync, NetworkStateType } from "expo-network";
import { coverUrls } from "../../data/library.ts";
import { book } from "../../data/schema.ts";
import { thumbnailName } from "../../data/thumbnail-name.ts";
import { dataChanged } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { excludeFromBackup } from "../downloads/backup";

// Cover thumbnails live in the documents folder rather than in expo-image's
// cache, which iOS may empty and which forgets files after a week: offline,
// the Library shows only what is here.
const folder = new Directory(Paths.document, "thumbnails");

let names: Set<string> | undefined;
// Aborts the run in progress when the thumbnails are deleted.
let run = new AbortController();

function downloaded() {
  if (names === undefined) {
    folder.create({ idempotent: true });
    excludeFromBackup(folder.uri);
    // Records rather than `list()`, which makes a native object per file and
    // takes most of a second for a few thousand.
    names = new Set(
      folder
        .listAsRecords()
        .map(({ uri }) => uri.slice(uri.lastIndexOf("/") + 1)),
    );
  }
  return names;
}

/** The thumbnail's file on the phone, or null when it is not downloaded. */
export function thumbnailFile(thumbnailUrl: string): string | null {
  const name = thumbnailName(thumbnailUrl);
  return downloaded().has(name) ? new File(folder, name).uri : null;
}

/**
 * Fetches one thumbnail ahead of the next run, on any network, so that a cover
 * just chosen shows in every list as soon as the copy names it. Without it the
 * lists load it from the server as usual.
 */
export async function keepThumbnail(
  server: string,
  token: string,
  thumbnailUrl: string,
) {
  const { signal } = run;
  const name = thumbnailName(thumbnailUrl);
  if (downloaded().has(name)) return;
  const file = new File(folder, name);
  try {
    await File.downloadFileAsync(`${server}${thumbnailUrl}`, file, {
      headers: { Authorization: `Bearer ${token}` },
      idempotent: true,
      signal,
    });
    if (signal.aborted) {
      if (file.exists) file.delete();
      return;
    }
    downloaded().add(name);
  } catch {}
}

const parallelDownloads = 6;
let running = false;

/**
 * Downloads the thumbnails of every book that has a cover and deletes those
 * no book uses any more. Only on Wi-Fi (thousands of covers are 50 to 100
 * MB); a call while a run is in progress does nothing. The run stops, and
 * keeps nothing it was fetching, once `current` says the session it was
 * started for is gone or the thumbnails are deleted.
 */
export async function downloadThumbnails(
  server: string,
  token: string,
  current: () => boolean,
) {
  if (running) return;
  running = true;
  const { signal } = run;
  const stopped = () => signal.aborted || !current();
  let stored = false;
  try {
    const wanted = new Map<string, string>();
    for (const row of localDb
      .select({
        id: book.id,
        coverPath: book.coverPath,
        coverTone: book.coverTone,
      })
      .from(book)
      .where(isNotNull(book.coverPath))
      .all()) {
      const url = coverUrls(row.id, row.coverPath, row.coverTone).thumbnailUrl;
      if (url) wanted.set(thumbnailName(url), url);
    }
    const have = downloaded();
    for (const name of have) {
      if (wanted.has(name)) continue;
      new File(folder, name).delete();
      have.delete(name);
    }

    const missing = [...wanted].filter(([name]) => !have.has(name));
    for (let i = 0; i < missing.length; i += parallelDownloads) {
      if (stopped() || !(await onWifi()) || stopped()) return;
      const results = await Promise.allSettled(
        missing.slice(i, i + parallelDownloads).map(async ([name, url]) => {
          const file = new File(folder, name);
          await File.downloadFileAsync(`${server}${url}`, file, {
            headers: { Authorization: `Bearer ${token}` },
            idempotent: true,
            signal,
          });
          // Finished after the thumbnails were deleted or the session ended.
          if (stopped()) {
            if (file.exists) file.delete();
            return;
          }
          have.add(name);
          stored = true;
        }),
      );
      if (stopped()) return;
      // The server stopped answering; the next refresh tries again.
      if (results.every((result) => result.status === "rejected")) return;
    }
  } finally {
    running = false;
    if (stored && !stopped()) dataChanged();
  }
}

async function onWifi() {
  const { type } = await getNetworkStateAsync();
  return type === NetworkStateType.WIFI;
}

/** Deletes every thumbnail, with the rest of the phone's copy. */
export function clearThumbnails() {
  run.abort();
  run = new AbortController();
  if (folder.exists) folder.delete();
  names = undefined;
}
