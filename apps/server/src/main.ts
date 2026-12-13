import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { systemClock } from "./clock.ts";
import { demoRequested, loadConfig, loadPaths, version } from "./config.ts";
import { openDatabase } from "./db/client.ts";
import { estimateMissingPageCountsOnce } from "./features/books/files.ts";
import { addDemoCovers } from "./features/demo/covers.ts";
import { serverToday } from "./features/demo/dates.ts";
import { forgetDemo, resetForDemo } from "./features/demo/reset.ts";
import { seedDemo } from "./features/demo/seed.ts";
import { removeLegacyUploadsOnce } from "./features/uploads/service.ts";

const paths = loadPaths();
// Before loadConfig, which would create files an unmarked folder must not get.
if (demoRequested()) resetForDemo(paths);
else forgetDemo(paths);
const config = loadConfig(paths);
const clock = systemClock;
const db = openDatabase(paths.dataDir);
const auth = createAuth(db, config);
if (config.demo) {
  const printed = await seedDemo(
    { config, paths, clock, db, auth },
    serverToday(clock),
  );
  void addDemoCovers(db, paths, config.catalogues, printed);
  console.log("Demo library ready");
}
// Books whose EPUB arrived before page counts were estimated.
void estimateMissingPageCountsOnce(db, paths).catch((error) =>
  console.warn(`Page counts not estimated: ${error}`),
);
void removeLegacyUploadsOnce(db, paths).catch((error) =>
  console.warn(`Legacy uploads folder not removed: ${error}`),
);

const server = serve(
  {
    fetch: createApp({ config, paths, clock, db, auth }).fetch,
    port: config.port,
  },
  (info) => console.log(`Hootshelf ${version} listening on port ${info.port}`),
);

// As PID 1 in a container Node ignores SIGTERM unless it is handled.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
