import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { systemClock } from "./clock.ts";
import { demoRequested, loadConfig, loadPaths, version } from "./config.ts";
import { openDatabase } from "./db/client.ts";
import { startBackups } from "./features/backup/service.ts";
import { fillCoverTonesOnce } from "./features/books/covers.ts";
import { stopEpubWorkIn } from "./features/books/epub-files.ts";
import { estimateMissingPageCountsOnce } from "./features/books/page-count.ts";
import { addDemoCovers } from "./features/demo/covers.ts";
import { serverToday } from "./features/demo/dates.ts";
import { forgetDemo, resetForDemo } from "./features/demo/reset.ts";
import { seedDemo } from "./features/demo/seed.ts";
import {
  resumeNameCheck,
  stopNameCheck,
} from "./features/files/check-names.ts";
import { recoverReplacements } from "./features/files/replacements.ts";
import { importCoversStored } from "./features/imports/service.ts";
import { recordMissingDigests } from "./features/kosync/digests.ts";
import { recountMarks } from "./features/marks/recount.ts";
import { endLineSearch } from "./features/transcripts/line-search-thread.ts";
import { startCopies, stopCopies } from "./features/transcripts/service.ts";
import {
  deleteStaleUploads,
  removeLegacyUploadsOnce,
} from "./features/uploads/service.ts";

const paths = loadPaths();
// Before loadConfig, which would create files an unmarked folder must not get.
if (demoRequested()) resetForDemo(paths);
else forgetDemo(paths);
const config = loadConfig(paths);
const clock = systemClock;
const db = openDatabase(paths.dataDir);
const auth = createAuth(db, config);
const deps = { config, paths, clock, db, auth, startId: randomUUID() };
// Before anything reads the files: a change a stop interrupted is undone.
await recoverReplacements(db, paths).catch((error) =>
  console.warn(`Interrupted file replacements not recovered: ${error}`),
);
if (config.demo) {
  const printed = await seedDemo(deps, serverToday(clock));
  void addDemoCovers(db, paths, config.catalogues, printed);
  console.log("Demo library ready");
}
// Books whose EPUB arrived before page counts were estimated.
void estimateMissingPageCountsOnce(db, paths).catch((error) =>
  console.warn(`Page counts not estimated: ${error}`),
);
// Covers stored before their tones were kept.
void fillCoverTonesOnce(db, paths).catch((error) =>
  console.warn(`Cover tones not filled: ${error}`),
);
// Bookmarks and highlights from before pages were counted by the text.
void recountMarks(db, paths).catch((error) =>
  console.warn(`Bookmarks not counted again: ${error}`),
);
// E-books stored before KOReader could sync.
void recordMissingDigests(db, paths.ebookDir).catch((error) =>
  console.warn(`KOReader digests not recorded: ${error}`),
);
void removeLegacyUploadsOnce(db, paths).catch((error) =>
  console.warn(`Legacy uploads folder not removed: ${error}`),
);
await deleteStaleUploads(paths, clock).catch((error) =>
  console.warn(`Stale uploads not cleaned: ${error}`),
);

const server = serve(
  {
    fetch: createApp(deps).fetch,
    port: config.port,
    ...(config.host ? { hostname: config.host } : {}),
  },
  (info) =>
    console.log(
      `Hootshelf ${version} listening on ${config.host ? `${config.host}, ` : ""}port ${info.port}`,
    ),
);
startBackups({ config, paths, clock, db });
resumeNameCheck(deps);
startCopies(deps);

/** How long requests and covers that are under way may take to finish at shutdown. */
const drainMs = 5000;

let stopping = false;
/**
 * Stops taking requests, lets those under way, an import's covers and the book
 * whose files are moving finish for a while and then closes the database, which
 * folds its write-ahead log into the file.
 */
function shutDown(signal: string) {
  if (stopping) return;
  stopping = true;
  stopEpubWorkIn(drainMs - 1000);
  console.log(`${signal}: shutting down`);
  const drained = setTimeout(drainMs);
  // Right away, so that no further book is begun while requests finish.
  const namesStopped = stopNameCheck(db);
  const copiesStopped = stopCopies(db);
  server.close(async () => {
    await Promise.race([
      Promise.all([importCoversStored(), namesStopped, copiesStopped]),
      drained,
    ]);
    // Before the database: only the last connection to close folds the
    // write-ahead log into the file.
    await endLineSearch();
    db.$client.close();
    process.exit(0);
  });
  if ("closeIdleConnections" in server) server.closeIdleConnections();
  void drained.then(() => {
    if ("closeAllConnections" in server) server.closeAllConnections();
  });
}

// As PID 1 in a container Node ignores SIGTERM unless it is handled.
process.on("SIGTERM", () => shutDown("SIGTERM"));
process.on("SIGINT", () => shutDown("SIGINT"));
