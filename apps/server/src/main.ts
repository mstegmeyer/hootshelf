import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { folders, loadConfig, version, webRoot } from "./config.ts";
import { openDatabase } from "./db/client.ts";
import { estimateMissingPageCountsOnce } from "./features/books/files.ts";
import { addDemoCovers } from "./features/demo/covers.ts";
import { serverToday } from "./features/demo/dates.ts";
import { forgetDemo, resetForDemo } from "./features/demo/reset.ts";
import { seedDemo } from "./features/demo/seed.ts";
import { removeLegacyUploadsOnce } from "./features/uploads/service.ts";

// Before loadConfig, which would create files an unmarked folder must not get.
if (process.env.DEMO === "on") resetForDemo(folders());
else forgetDemo(folders());
const config = loadConfig();
const db = openDatabase(config.dataDir);
const auth = createAuth(db, config);
if (config.demo) {
  const printed = await seedDemo(db, auth, config, serverToday());
  void addDemoCovers(db, printed);
  console.log("Demo library ready");
}
// Books whose EPUB arrived before page counts were estimated.
void estimateMissingPageCountsOnce(db, config.dataDir, config.ebookDir).catch(
  (error) => console.warn(`Page counts not estimated: ${error}`),
);
void removeLegacyUploadsOnce(db, config.dataDir).catch((error) =>
  console.warn(`Legacy uploads folder not removed: ${error}`),
);
const production = process.env.NODE_ENV === "production";

const server = serve(
  {
    fetch: createApp(db, auth, {
      ebookDir: config.ebookDir,
      audiobookDir: config.audiobookDir,
      buyLink: config.buyLink,
      demo: config.demo,
      webRoot: production ? webRoot : undefined,
    }).fetch,
    port: config.port,
  },
  (info) => console.log(`Hootshelf ${version} listening on port ${info.port}`),
);

// As PID 1 in a container Node ignores SIGTERM unless it is handled.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
