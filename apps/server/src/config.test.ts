import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  demoRequested,
  loadCatalogues,
  loadConfig,
  loadPaths,
  pathsIn,
} from "./config.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function tempPaths() {
  const root = mkdtempSync(join(tmpdir(), "hootshelf-config-"));
  dirs.push(root);
  return pathsIn({
    dataDir: join(root, "data"),
    ebookDir: join(root, "ebook"),
    audiobookDir: join(root, "audiobook"),
  });
}

test("a version that a container kept from an older image is ignored", async () => {
  vi.stubEnv("HOOTSHELF_VERSION", "0.1.0");
  vi.resetModules();
  const { version } = await import("./config.ts");
  vi.unstubAllEnvs();
  expect(version).toBe("dev");
});

test("the folders default to ./data, ./ebook and ./audiobook", () => {
  expect(loadPaths({})).toMatchObject({
    dataDir: resolve("./data"),
    ebookDir: resolve("./ebook"),
    audiobookDir: resolve("./audiobook"),
  });
});

test("EBOOK_DIR and AUDIOBOOK_DIR set the folders", () => {
  const set = loadPaths({ EBOOK_DIR: "/tmp/e", AUDIOBOOK_DIR: "/tmp/a" });
  expect(set.ebookDir).toBe("/tmp/e");
  expect(set.audiobookDir).toBe("/tmp/a");
});

test("the other folders lie in the data, e-book and audiobook folders", () => {
  expect(
    loadPaths({
      DATA_DIR: "/tmp/d",
      EBOOK_DIR: "/tmp/e",
      AUDIOBOOK_DIR: "/tmp/a",
    }),
  ).toMatchObject({
    coversDir: join("/tmp/d", "covers"),
    demoCacheDir: join("/tmp/d", "demo-cache"),
    uploadsDir: join("/tmp/a", "_uploads"),
    importDir: join("/tmp/a", "_import"),
    ebookImportDir: join("/tmp/e", "_import"),
  });
});

test("LIBRARY_DIR without EBOOK_DIR is refused", () => {
  expect(() => loadPaths({ LIBRARY_DIR: "/tmp/old" })).toThrow(
    "LIBRARY_DIR is now EBOOK_DIR",
  );
});

test("LIBRARY_DIR beside EBOOK_DIR is ignored", () => {
  expect(
    loadPaths({ LIBRARY_DIR: "/tmp/old", EBOOK_DIR: "/tmp/e" }).ebookDir,
  ).toBe("/tmp/e");
});

test("backups are off unless BACKUP_DIR names a folder", () => {
  expect(loadPaths({}).backupDir).toBeNull();
  expect(loadPaths({ BACKUP_DIR: " " }).backupDir).toBeNull();
  expect(loadPaths({ BACKUP_DIR: "/tmp/b" }).backupDir).toBe("/tmp/b");
});

test("3 daily, 4 weekly and 6 monthly backups are kept unless set", () => {
  expect(loadConfig(tempPaths(), {}).backupKeep).toEqual({
    daily: 3,
    weekly: 4,
    monthly: 6,
  });
  expect(
    loadConfig(tempPaths(), {
      BACKUP_KEEP_DAILY: "7",
      BACKUP_KEEP_WEEKLY: "0",
      BACKUP_KEEP_MONTHLY: "",
    }).backupKeep,
  ).toEqual({ daily: 7, weekly: 0, monthly: 6 });
});

test.each([
  ["BACKUP_KEEP_DAILY", "0", "from 1"],
  ["BACKUP_KEEP_DAILY", "-1", "from 1"],
  ["BACKUP_KEEP_WEEKLY", "1.5", "from 0"],
  ["BACKUP_KEEP_MONTHLY", "six", "from 0"],
])("%s refuses %j", (name, value, allowed) => {
  expect(() => loadConfig(tempPaths(), { [name]: value })).toThrow(
    `${name} must be a whole number ${allowed}, got "${value}"`,
  );
});

test("the catalogues default to the public services, without Google", () => {
  expect(loadCatalogues({})).toEqual({
    openLibrary: "https://openlibrary.org",
    openLibraryCovers: "https://covers.openlibrary.org",
    googleBooks: "https://www.googleapis.com",
    googleBooksApiKey: null,
    dnb: "https://services.dnb.de/sru/dnb",
    dnbCovers: null,
    bnf: "https://catalogue.bnf.fr/api/SRU",
    bne: "https://catalogo.bne.es/view/sru/34BNE_INST",
  });
});

test("the catalogue settings lose a trailing slash", () => {
  const set = loadCatalogues({
    OPEN_LIBRARY_URL: "http://localhost:4010/",
    DNB_COVERS_URL: "http://localhost:4020/cover//",
    GOOGLE_BOOKS_API_KEY: "key",
  });
  expect(set).toMatchObject({
    openLibrary: "http://localhost:4010",
    dnbCovers: "http://localhost:4020/cover",
    googleBooksApiKey: "key",
  });
});

describe("loadConfig", () => {
  test("defaults are applied when env is empty", () => {
    const config = loadConfig(tempPaths(), {});
    expect(config).toMatchObject({
      port: 3000,
      host: undefined,
      baseUrl: undefined,
      trustProxy: 0,
      trustedOrigins: [],
      buyLink: true,
      demo: false,
      production: false,
    });
    expect(config.authSecret.length).toBeGreaterThanOrEqual(32);
  });

  test("validates PORT is an integer in 1..65535", () => {
    expect(loadConfig(tempPaths(), { PORT: "1" }).port).toBe(1);
    expect(loadConfig(tempPaths(), { PORT: "8080" }).port).toBe(8080);
    expect(loadConfig(tempPaths(), { PORT: "65535" }).port).toBe(65535);

    for (const invalid of [
      "",
      "  ",
      "0",
      "-1",
      "65536",
      "3000.5",
      "abc",
      "1e3",
    ]) {
      expect(() => loadConfig(tempPaths(), { PORT: invalid }), invalid).toThrow(
        /PORT/,
      );
    }
  });

  test("parses optional HOST", () => {
    expect(loadConfig(tempPaths(), {}).host).toBeUndefined();
    expect(loadConfig(tempPaths(), { HOST: "" }).host).toBeUndefined();
    expect(loadConfig(tempPaths(), { HOST: "   " }).host).toBeUndefined();
    expect(loadConfig(tempPaths(), { HOST: "127.0.0.1" }).host).toBe(
      "127.0.0.1",
    );
    expect(loadConfig(tempPaths(), { HOST: " ::1 " }).host).toBe("::1");
  });

  test("validates and normalizes BASE_URL", () => {
    expect(loadConfig(tempPaths(), { BASE_URL: "" }).baseUrl).toBeUndefined();
    expect(
      loadConfig(tempPaths(), { BASE_URL: "https://books.example.net" })
        .baseUrl,
    ).toBe("https://books.example.net");
    expect(
      loadConfig(tempPaths(), { BASE_URL: "https://books.example.net///" })
        .baseUrl,
    ).toBe("https://books.example.net");
    expect(
      loadConfig(tempPaths(), { BASE_URL: "http://localhost:3000/app/" })
        .baseUrl,
    ).toBe("http://localhost:3000/app");

    for (const invalid of [
      "books.example.net",
      "ftp://books.example.net",
      "javascript:alert(1)",
      "not a url",
    ]) {
      expect(
        () => loadConfig(tempPaths(), { BASE_URL: invalid }),
        invalid,
      ).toThrow(/BASE_URL/);
    }
  });

  test("validates AUTH_SECRET length when explicitly set", () => {
    const valid = "a".repeat(32);
    expect(loadConfig(tempPaths(), { AUTH_SECRET: valid }).authSecret).toBe(
      valid,
    );
    expect(
      loadConfig(tempPaths(), { AUTH_SECRET: "" }).authSecret.length,
    ).toBeGreaterThanOrEqual(32);
    expect(() => loadConfig(tempPaths(), { AUTH_SECRET: "too-short" })).toThrow(
      /AUTH_SECRET/,
    );
    expect(() =>
      loadConfig(tempPaths(), { AUTH_SECRET: "a".repeat(31) }),
    ).toThrow(/AUTH_SECRET/);
  });

  test("strictly parses BUY_LINK and DEMO booleans", () => {
    for (const truthy of ["on", "ON", "true", "True", "1"]) {
      expect(loadConfig(tempPaths(), { BUY_LINK: truthy }).buyLink).toBe(true);
      expect(loadConfig(tempPaths(), { DEMO: truthy }).demo).toBe(true);
      expect(demoRequested({ DEMO: truthy })).toBe(true);
    }
    for (const falsy of ["off", "OFF", "false", "False", "0"]) {
      expect(loadConfig(tempPaths(), { BUY_LINK: falsy }).buyLink).toBe(false);
      expect(loadConfig(tempPaths(), { DEMO: falsy }).demo).toBe(false);
      expect(demoRequested({ DEMO: falsy })).toBe(false);
    }
    for (const invalid of ["", "yes", "no", "2", "enabled"]) {
      expect(
        () => loadConfig(tempPaths(), { BUY_LINK: invalid }),
        `BUY_LINK=${invalid}`,
      ).toThrow(/BUY_LINK/);
      expect(
        () => loadConfig(tempPaths(), { DEMO: invalid }),
        `DEMO=${invalid}`,
      ).toThrow(/DEMO/);
      expect(() => demoRequested({ DEMO: invalid })).toThrow(/DEMO/);
    }
  });

  test("parses TRUST_PROXY as off/on or a positive hop count", () => {
    expect(loadConfig(tempPaths(), {}).trustProxy).toBe(0);
    for (const off of ["off", "OFF", "false", "False", "0"]) {
      expect(loadConfig(tempPaths(), { TRUST_PROXY: off }).trustProxy).toBe(0);
    }
    for (const one of ["on", "ON", "true", "True", "1"]) {
      expect(loadConfig(tempPaths(), { TRUST_PROXY: one }).trustProxy).toBe(1);
    }
    expect(loadConfig(tempPaths(), { TRUST_PROXY: "2" }).trustProxy).toBe(2);
    expect(loadConfig(tempPaths(), { TRUST_PROXY: "5" }).trustProxy).toBe(5);

    for (const invalid of ["", "-1", "1.5", "yes", "abc", "00"]) {
      expect(
        () => loadConfig(tempPaths(), { TRUST_PROXY: invalid }),
        invalid,
      ).toThrow(/TRUST_PROXY/);
    }
  });

  test("parses and validates comma-separated TRUSTED_ORIGINS", () => {
    expect(loadConfig(tempPaths(), {}).trustedOrigins).toEqual([]);
    expect(
      loadConfig(tempPaths(), { TRUSTED_ORIGINS: "" }).trustedOrigins,
    ).toEqual([]);
    expect(
      loadConfig(tempPaths(), {
        TRUSTED_ORIGINS:
          "https://books.example.net/, http://192.168.1.10:3000/ ,",
      }).trustedOrigins,
    ).toEqual(["https://books.example.net", "http://192.168.1.10:3000"]);

    for (const invalid of [
      "books.example.net",
      "https://books.example.net, ftp://bad.example",
    ]) {
      expect(
        () => loadConfig(tempPaths(), { TRUSTED_ORIGINS: invalid }),
        invalid,
      ).toThrow(/TRUSTED_ORIGINS/);
    }
  });
});
