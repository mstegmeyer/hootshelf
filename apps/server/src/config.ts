import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import packageJson from "../package.json" with { type: "json" };

export const version = packageJson.version;

// Resolved from this module, which sits one level below the package root both
// as src/config.ts and inside the production bundle dist/main.js.
export const migrationsFolder = join(import.meta.dirname, "../drizzle");
export const webRoot = join(import.meta.dirname, "../../web/dist");
export const demoFolder = join(import.meta.dirname, "../demo");

export type Config = {
  port: number;
  dataDir: string;
  /** Where e-book files live; may be a synced or network folder. */
  libraryDir: string;
  authSecret: string;
  baseUrl: string | undefined;
  /** The apps show a buy link on wishlist books unless `BUY_LINK=off`. */
  buyLink: boolean;
  /** `DEMO=on` empties both folders on every start and fills them with a demo household. */
  demo: boolean;
};

export function folders(env = process.env): {
  dataDir: string;
  libraryDir: string;
} {
  return {
    dataDir: resolve(env.DATA_DIR ?? "./data"),
    libraryDir: resolve(env.LIBRARY_DIR ?? "./library"),
  };
}

export function loadConfig(env = process.env): Config {
  const { dataDir, libraryDir } = folders(env);
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(libraryDir, { recursive: true });
  return {
    port: Number(env.PORT ?? 3000),
    dataDir,
    libraryDir,
    authSecret: env.AUTH_SECRET || persistedSecret(dataDir),
    baseUrl: env.BASE_URL || undefined,
    buyLink: env.BUY_LINK !== "off",
    demo: env.DEMO === "on",
  };
}

function persistedSecret(dataDir: string): string {
  const file = join(dataDir, "auth-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("base64url");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}
