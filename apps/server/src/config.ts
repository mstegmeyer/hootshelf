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

/** The folders inside the audiobook folder that hold no audiobook. */
export const importFolder = "_import";
export const uploadsFolder = "_uploads";
/** The demo's cache inside the data folder, kept across its resets. */
export const demoCacheFolder = "demo-cache";

type Env = Record<string, string | undefined>;

/** Every folder the server reads or writes. */
export type Paths = {
  /** DATA_DIR: the database, the auth secret and the covers. */
  dataDir: string;
  /** Where e-book files live; may be a synced or network folder. */
  ebookDir: string;
  /** Where audiobook files live; may be a synced or network folder. */
  audiobookDir: string;
  coversDir: string;
  /** Uploads in progress, `<audiobookDir>/_uploads`. */
  uploadsDir: string;
  /** Entries to import, `<audiobookDir>/_import`. */
  importDir: string;
  /** The demo's cover cache, which its resets keep. */
  demoCacheDir: string;
  /** The built web app, served in production. */
  webDir: string;
};

/** Where the catalogues are asked, and which of them are. */
export type Catalogues = {
  openLibrary: string;
  openLibraryCovers: string;
  googleBooks: string;
  /** Google requires a key for every request, so it is asked only with one. */
  googleBooksApiKey: string | null;
  dnb: string;
  /**
   * Off unless configured: the DNB shows these covers under an agreement for
   * libraries and sends everyone else to the VLB for re-use.
   */
  dnbCovers: string | null;
};

export type Config = {
  port: number;
  authSecret: string;
  baseUrl: string | undefined;
  /** The apps show a buy link on wishlist books unless `BUY_LINK=off`. */
  buyLink: boolean;
  /** `DEMO=on` empties both folders on every start and fills them with a demo household. */
  demo: boolean;
  /** `NODE_ENV=production`: the server also serves the web app. */
  production: boolean;
  catalogues: Catalogues;
};

export function loadPaths(env: Env = process.env): Paths {
  if (env.LIBRARY_DIR && !env.EBOOK_DIR) {
    throw new Error(
      "LIBRARY_DIR is now EBOOK_DIR: rename the setting. Audiobooks go to AUDIOBOOK_DIR.",
    );
  }
  return pathsIn({
    dataDir: resolve(env.DATA_DIR ?? "./data"),
    ebookDir: resolve(env.EBOOK_DIR ?? "./ebook"),
    audiobookDir: resolve(env.AUDIOBOOK_DIR ?? "./audiobook"),
  });
}

/** All paths, from the three folders the settings name (and the web app's). */
export function pathsIn({
  dataDir,
  ebookDir,
  audiobookDir,
  webDir = webRoot,
}: Pick<Paths, "dataDir" | "ebookDir" | "audiobookDir"> &
  Partial<Pick<Paths, "webDir">>): Paths {
  return {
    dataDir,
    ebookDir,
    audiobookDir,
    coversDir: join(dataDir, "covers"),
    uploadsDir: join(audiobookDir, uploadsFolder),
    importDir: join(audiobookDir, importFolder),
    demoCacheDir: join(dataDir, demoCacheFolder),
    webDir,
  };
}

/** Whether `DEMO=on`; read before `loadConfig`, which writes to the folders. */
export const demoRequested = (env: Env = process.env) => env.DEMO === "on";

/**
 * Reads every setting. Creates the three folders and, unless `AUTH_SECRET` is
 * set, keeps a generated secret in the data folder.
 */
export function loadConfig(paths: Paths, env: Env = process.env): Config {
  mkdirSync(paths.dataDir, { recursive: true });
  mkdirSync(paths.ebookDir, { recursive: true });
  mkdirSync(paths.audiobookDir, { recursive: true });
  return {
    port: Number(env.PORT ?? 3000),
    authSecret: env.AUTH_SECRET || persistedSecret(paths.dataDir),
    baseUrl: env.BASE_URL || undefined,
    buyLink: env.BUY_LINK !== "off",
    demo: demoRequested(env),
    production: env.NODE_ENV === "production",
    catalogues: loadCatalogues(env),
  };
}

const withoutSlash = (url: string) => {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") end--;
  return url.slice(0, end);
};

export function loadCatalogues(env: Env = {}): Catalogues {
  return {
    openLibrary: withoutSlash(
      env.OPEN_LIBRARY_URL || "https://openlibrary.org",
    ),
    openLibraryCovers: withoutSlash(
      env.OPEN_LIBRARY_COVERS_URL || "https://covers.openlibrary.org",
    ),
    googleBooks: withoutSlash(
      env.GOOGLE_BOOKS_URL || "https://www.googleapis.com",
    ),
    googleBooksApiKey: env.GOOGLE_BOOKS_API_KEY || null,
    dnb: withoutSlash(env.DNB_SRU_URL || "https://services.dnb.de/sru/dnb"),
    dnbCovers: env.DNB_COVERS_URL ? withoutSlash(env.DNB_COVERS_URL) : null,
  };
}

function persistedSecret(dataDir: string): string {
  const file = join(dataDir, "auth-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("base64url");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}
