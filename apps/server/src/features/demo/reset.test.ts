import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../config.ts";
import { coverCacheFolder, demoMarker, resetForDemo } from "./reset.ts";

let root: string;
let dataDir: string;
let libraryDir: string;

function put(file: string) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "x");
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "hootshelf-demo-"));
  dataDir = join(root, "data");
  libraryDir = join(root, "library");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("demo flag", () => {
  it("reads DEMO=on", () => {
    const env = { DATA_DIR: dataDir, LIBRARY_DIR: libraryDir };
    expect(loadConfig({ ...env, DEMO: "on" }).demo).toBe(true);
    expect(loadConfig(env).demo).toBe(false);
    expect(loadConfig({ ...env, DEMO: "yes" }).demo).toBe(false);
  });
});

describe("resetForDemo", () => {
  it("creates missing folders and marks them", () => {
    resetForDemo({ dataDir, libraryDir });
    expect(readdirSync(dataDir)).toEqual([demoMarker]);
    expect(readdirSync(libraryDir)).toEqual([demoMarker]);
  });

  it("empties marked folders but keeps the cover cache", () => {
    const cachedCover = join(coverCacheFolder, "covers", "9780000000001");
    for (const file of [
      demoMarker,
      "library.db",
      "auth-secret",
      "covers/a.jpg",
      cachedCover,
    ]) {
      put(join(dataDir, file));
    }
    put(join(libraryDir, demoMarker));
    put(join(libraryDir, "Austen, Jane", "Emma.epub"));

    resetForDemo({ dataDir, libraryDir });

    expect(readdirSync(dataDir).sort()).toEqual([demoMarker, coverCacheFolder]);
    expect(existsSync(join(dataDir, cachedCover))).toBe(true);
    expect(readdirSync(libraryDir)).toEqual([demoMarker]);
  });

  it("refuses a data folder with a library in it", () => {
    put(join(dataDir, "library.db"));
    put(join(dataDir, "auth-secret"));

    expect(() => resetForDemo({ dataDir, libraryDir })).toThrow(dataDir);
    expect(existsSync(join(dataDir, "library.db"))).toBe(true);
    expect(existsSync(join(dataDir, "auth-secret"))).toBe(true);
  });

  it("checks both folders before wiping either", () => {
    put(join(dataDir, demoMarker));
    put(join(dataDir, "library.db"));
    put(join(libraryDir, "Austen, Jane", "Emma.epub"));

    expect(() => resetForDemo({ dataDir, libraryDir })).toThrow(libraryDir);
    expect(existsSync(join(dataDir, "library.db"))).toBe(true);
  });
});
