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
import {
  coverCacheFolder,
  demoMarker,
  forgetDemo,
  resetForDemo,
} from "./reset.ts";

let root: string;
let dataDir: string;
let ebookDir: string;
let audiobookDir: string;

function put(file: string) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "x");
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "hootshelf-demo-"));
  dataDir = join(root, "data");
  ebookDir = join(root, "ebook");
  audiobookDir = join(root, "audiobook");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("demo flag", () => {
  it("reads DEMO=on", () => {
    const env = {
      DATA_DIR: dataDir,
      EBOOK_DIR: ebookDir,
      AUDIOBOOK_DIR: audiobookDir,
    };
    expect(loadConfig({ ...env, DEMO: "on" }).demo).toBe(true);
    expect(loadConfig(env).demo).toBe(false);
    expect(loadConfig({ ...env, DEMO: "yes" }).demo).toBe(false);
  });
});

describe("resetForDemo", () => {
  it("creates missing folders and marks them", () => {
    resetForDemo({ dataDir, ebookDir, audiobookDir });
    expect(readdirSync(dataDir)).toEqual([demoMarker]);
    expect(readdirSync(ebookDir)).toEqual([demoMarker]);
    expect(readdirSync(audiobookDir)).toEqual([demoMarker]);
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
    put(join(ebookDir, demoMarker));
    put(join(ebookDir, "Austen, Jane", "Emma.epub"));

    resetForDemo({ dataDir, ebookDir, audiobookDir });

    expect(readdirSync(dataDir).sort()).toEqual([demoMarker, coverCacheFolder]);
    expect(existsSync(join(dataDir, cachedCover))).toBe(true);
    expect(readdirSync(ebookDir)).toEqual([demoMarker]);
  });

  it("empties the audiobook folder and marks it", () => {
    put(join(audiobookDir, demoMarker));
    put(join(audiobookDir, "Austen, Jane", "Emma", "01.mp3"));

    resetForDemo({ dataDir, ebookDir, audiobookDir });

    expect(readdirSync(audiobookDir)).toEqual([demoMarker]);
  });

  it("refuses an audiobook folder that holds files the demo did not create", () => {
    put(join(audiobookDir, "Austen, Jane", "Emma", "01.mp3"));

    expect(() => resetForDemo({ dataDir, ebookDir, audiobookDir })).toThrow(
      audiobookDir,
    );
    expect(
      existsSync(join(audiobookDir, "Austen, Jane", "Emma", "01.mp3")),
    ).toBe(true);
  });

  it("refuses a data folder with a library in it", () => {
    put(join(dataDir, "library.db"));
    put(join(dataDir, "auth-secret"));

    expect(() => resetForDemo({ dataDir, ebookDir, audiobookDir })).toThrow(
      dataDir,
    );
    expect(existsSync(join(dataDir, "library.db"))).toBe(true);
    expect(existsSync(join(dataDir, "auth-secret"))).toBe(true);
  });

  it("checks both folders before wiping either", () => {
    put(join(dataDir, demoMarker));
    put(join(dataDir, "library.db"));
    put(join(ebookDir, "Austen, Jane", "Emma.epub"));

    expect(() => resetForDemo({ dataDir, ebookDir, audiobookDir })).toThrow(
      ebookDir,
    );
    expect(existsSync(join(dataDir, "library.db"))).toBe(true);
  });
});

describe("forgetDemo", () => {
  it("removes both markers and nothing else", () => {
    put(join(dataDir, demoMarker));
    put(join(ebookDir, demoMarker));
    put(join(audiobookDir, demoMarker));
    put(join(dataDir, "library.db"));
    put(join(ebookDir, "books", "a.epub"));
    forgetDemo({ dataDir, ebookDir, audiobookDir });
    expect(existsSync(join(dataDir, demoMarker))).toBe(false);
    expect(existsSync(join(ebookDir, demoMarker))).toBe(false);
    expect(existsSync(join(audiobookDir, demoMarker))).toBe(false);
    expect(readdirSync(dataDir)).toEqual(["library.db"]);
    expect(existsSync(join(ebookDir, "books", "a.epub"))).toBe(true);
  });

  it("does nothing when folders or markers are missing", () => {
    expect(() => forgetDemo({ dataDir, ebookDir, audiobookDir })).not.toThrow();
    mkdirSync(dataDir);
    expect(() => forgetDemo({ dataDir, ebookDir, audiobookDir })).not.toThrow();
  });

  it("makes a later demo start refuse the folder", () => {
    resetForDemo({ dataDir, ebookDir, audiobookDir });
    put(join(dataDir, "library.db"));
    forgetDemo({ dataDir, ebookDir, audiobookDir });
    expect(() => resetForDemo({ dataDir, ebookDir, audiobookDir })).toThrow(
      /Refusing/,
    );
    expect(existsSync(join(dataDir, "library.db"))).toBe(true);
  });
});
