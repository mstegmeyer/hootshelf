import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

// Resolved from this module, which sits one level below the package root both
// as src/config.ts and inside the production bundle dist/main.js.
export const migrationsFolder = join(import.meta.dirname, "../drizzle");
export const webRoot = join(import.meta.dirname, "../../web/dist");
export const demoFolder = join(import.meta.dirname, "../demo");

// The release's version, which only the Docker image has. A file and not a
// variable: a Synology NAS keeps a container's variables when its image is
// updated, so it would go on naming the old version.
const versionFile = join(import.meta.dirname, "../version");
export const version = existsSync(versionFile)
  ? readFileSync(versionFile, "utf8").trim()
  : "dev";

/** The folders inside the e-book and audiobook folders that hold no book. */
export const importFolder = "_import";
export const uploadsFolder = "_uploads";
/** The demo's cache inside the data folder, kept across its resets. */
export const demoCacheFolder = "demo-cache";
/** Reading history import previews in progress, inside the data folder. */
export const readingImportsFolder = "reading-imports";
/** Where a backup is put together, inside the data folder. */
export const backupWorkFolder = "backup-work";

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
  /** Audiobooks to import, `<audiobookDir>/_import`. */
  importDir: string;
  /** E-books to import, `<ebookDir>/_import`. */
  ebookImportDir: string;
  /** The demo's cover cache, which its resets keep. */
  demoCacheDir: string;
  /** Reading history import previews in progress, `<dataDir>/reading-imports`. */
  readingImportsDir: string;
  /** BACKUP_DIR: where the daily backups go; null makes none. */
  backupDir: string | null;
  /** Where a backup is put together, `<dataDir>/backup-work`. */
  backupWorkDir: string;
  /** The built web app, served in production. */
  webDir: string;
};

/** The metadata catalogues the server can ask. */
export const catalogueIds = [
  "openlibrary",
  "googlebooks",
  "dnb",
  "bnf",
  "bne",
] as const;
export type CatalogueId = (typeof catalogueIds)[number];

/** The DNB's cover service, used when enabled in settings without `DNB_COVERS_URL`. */
export const defaultDnbCoversUrl = "https://portal.dnb.de/opac/mvb/cover";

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
  bnf: string;
  bne: string;
  /** Order in which catalogues are asked; defaults to that of `catalogueIds`. */
  order?: readonly CatalogueId[];
  /** Which catalogues are turned on; all on by default. */
  enabled?: Record<CatalogueId, boolean>;
  /**
   * Ask the national catalogue of the ISBN first regardless of `order`; on by
   * default. Named after the DNB, which was the only one in 1.0.
   */
  dnbFirstForGerman?: boolean;
};

/** How many backups are kept: the newest ones, and the newest per week and month. */
export type BackupKeep = { daily: number; weekly: number; monthly: number };

export type Config = {
  port: number;
  host: string | undefined;
  authSecret: string;
  baseUrl: string | undefined;
  /** Number of reverse-proxy hops to trust for `X-Forwarded-For`; 0 ignores it. */
  trustProxy: number;
  /** Additional origins accepted by Better Auth, from `TRUSTED_ORIGINS`. */
  trustedOrigins: string[];
  /** The apps show a buy link on wishlist books unless `BUY_LINK=off`. */
  buyLink: boolean;
  /** `DEMO=on` empties both folders on every start and fills them with a demo household. */
  demo: boolean;
  /** `NODE_ENV=production`: the server also serves the web app. */
  production: boolean;
  catalogues: Catalogues;
  backupKeep: BackupKeep;
};

export function loadPaths(env: Env = process.env): Paths {
  // Hard-fail guard for installs upgrading from 0.3 or earlier (LIBRARY_DIR -> EBOOK_DIR).
  if (env.LIBRARY_DIR && !env.EBOOK_DIR) {
    throw new Error(
      "LIBRARY_DIR is now EBOOK_DIR: rename the setting. Audiobooks go to AUDIOBOOK_DIR.",
    );
  }
  return pathsIn({
    dataDir: resolve(env.DATA_DIR ?? "./data"),
    ebookDir: resolve(env.EBOOK_DIR ?? "./ebook"),
    audiobookDir: resolve(env.AUDIOBOOK_DIR ?? "./audiobook"),
    backupDir: env.BACKUP_DIR?.trim() ? resolve(env.BACKUP_DIR) : null,
  });
}

/** All paths, from the folders the settings name (and the web app's). */
export function pathsIn({
  dataDir,
  ebookDir,
  audiobookDir,
  backupDir = null,
  webDir = webRoot,
}: Pick<Paths, "dataDir" | "ebookDir" | "audiobookDir"> &
  Partial<Pick<Paths, "backupDir" | "webDir">>): Paths {
  return {
    dataDir,
    ebookDir,
    audiobookDir,
    coversDir: join(dataDir, "covers"),
    uploadsDir: join(audiobookDir, uploadsFolder),
    importDir: join(audiobookDir, importFolder),
    ebookImportDir: join(ebookDir, importFolder),
    demoCacheDir: join(dataDir, demoCacheFolder),
    readingImportsDir: join(dataDir, readingImportsFolder),
    backupDir,
    backupWorkDir: join(dataDir, backupWorkFolder),
    webDir,
  };
}

/** Whether `DEMO` is enabled; read before `loadConfig`, which writes to the folders. */
export const demoRequested = (env: Env = process.env) =>
  parseBoolean("DEMO", env.DEMO, false);

/**
 * Reads every setting. Creates the three folders and, unless `AUTH_SECRET` is
 * set, keeps a generated secret in the data folder.
 */
export function loadConfig(paths: Paths, env: Env = process.env): Config {
  const port = parsePort(env.PORT);
  const host = parseHost(env.HOST);
  const baseUrl = parseBaseUrl(env.BASE_URL);
  const trustProxy = parseTrustProxy(env.TRUST_PROXY);
  const trustedOrigins = parseTrustedOrigins(env.TRUSTED_ORIGINS);
  const buyLink = parseBoolean("BUY_LINK", env.BUY_LINK, true);
  const demo = demoRequested(env);
  const explicitSecret = parseAuthSecret(env.AUTH_SECRET);
  const catalogues = loadCatalogues(env);
  const backupKeep = loadBackupKeep(env);

  mkdirSync(paths.dataDir, { recursive: true });
  mkdirSync(paths.ebookDir, { recursive: true });
  mkdirSync(paths.audiobookDir, { recursive: true });
  return {
    port,
    host,
    authSecret: explicitSecret ?? persistedSecret(paths.dataDir),
    baseUrl,
    trustProxy,
    trustedOrigins,
    buyLink,
    demo,
    production: env.NODE_ENV === "production",
    catalogues,
    backupKeep,
  };
}

function parseBoolean(
  name: string,
  raw: string | undefined,
  defaultValue: boolean,
): boolean {
  if (raw === undefined) return defaultValue;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "on" || normalized === "true" || normalized === "1") {
    return true;
  }
  if (normalized === "off" || normalized === "false" || normalized === "0") {
    return false;
  }
  throw new Error(
    `${name} must be on/true/1 or off/false/0, got ${JSON.stringify(raw)}`,
  );
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return 3000;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const port = Number(trimmed);
    if (Number.isInteger(port) && port >= 1 && port <= 65535) return port;
  }
  throw new Error(
    `PORT must be an integer between 1 and 65535, got ${JSON.stringify(raw)}`,
  );
}

function parseHost(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed || undefined;
}

function parseHttpUrl(name: string, raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `${name} must be a valid http:// or https:// URL, got ${JSON.stringify(raw)}`,
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `${name} must use http: or https:, got ${JSON.stringify(raw)}`,
    );
  }
  return withoutSlash(parsed.toString());
}

function parseBaseUrl(raw: string | undefined): string | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  return parseHttpUrl("BASE_URL", raw);
}

function parseAuthSecret(raw: string | undefined): string | undefined {
  if (raw === undefined || raw === "") return undefined;
  if (raw.length < 32) {
    throw new Error("AUTH_SECRET must be at least 32 characters long");
  }
  return raw;
}

function parseTrustProxy(raw: string | undefined): number {
  if (raw === undefined) return 0;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "off" || normalized === "false" || normalized === "0") {
    return 0;
  }
  if (normalized === "on" || normalized === "true" || normalized === "1") {
    return 1;
  }
  if (/^\d+$/.test(normalized)) {
    const hops = Number(normalized);
    if (Number.isSafeInteger(hops) && hops >= 1) return hops;
  }
  throw new Error(
    `TRUST_PROXY must be off/false/0, on/true/1, or a positive integer, got ${JSON.stringify(raw)}`,
  );
}

function parseTrustedOrigins(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === "") return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => parseHttpUrl("TRUSTED_ORIGINS", entry));
}

function parseCount(
  name: string,
  raw: string | undefined,
  fallback: number,
  min: number,
): number {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  if (/^\d+$/.test(trimmed)) {
    const count = Number(trimmed);
    if (Number.isSafeInteger(count) && count >= min) return count;
  }
  throw new Error(
    `${name} must be a whole number from ${min}, got ${JSON.stringify(raw)}`,
  );
}

function loadBackupKeep(env: Env): BackupKeep {
  return {
    daily: parseCount("BACKUP_KEEP_DAILY", env.BACKUP_KEEP_DAILY, 3, 1),
    weekly: parseCount("BACKUP_KEEP_WEEKLY", env.BACKUP_KEEP_WEEKLY, 4, 0),
    monthly: parseCount("BACKUP_KEEP_MONTHLY", env.BACKUP_KEEP_MONTHLY, 6, 0),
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
    bnf: withoutSlash(env.BNF_SRU_URL || "https://catalogue.bnf.fr/api/SRU"),
    bne: withoutSlash(
      env.BNE_SRU_URL || "https://catalogo.bne.es/view/sru/34BNE_INST",
    ),
  };
}

function persistedSecret(dataDir: string): string {
  const file = join(dataDir, "auth-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("base64url");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}
