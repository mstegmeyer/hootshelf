import type { Auth } from "./auth.ts";
import type { Clock } from "./clock.ts";
import type { Config, Paths } from "./config.ts";
import type { Db } from "./db/client.ts";

/**
 * What the server runs on, built once at start and passed to `createApp`,
 * which puts each part on `c.var`. A service takes only the parts it uses.
 */
export type Deps = {
  config: Config;
  paths: Paths;
  clock: Clock;
  db: Db;
  auth: Auth;
  /** Another one at every start: it tells phones that a backup may have been restored. */
  startId: string;
};
