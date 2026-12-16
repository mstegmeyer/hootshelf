import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { checkDockerfileSync } from "./check-dockerfile-sync.mjs";
import {
  APP_CONFIG_FILE,
  checkVersionParity,
  PACKAGE_FILES,
} from "./check-version-parity.mjs";
import { setVersion } from "./set-version.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

function writeFixture(root, relPath, content) {
  const full = join(root, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function makeVersionRepo(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hootshelf-version-"));
  const versions = {
    "apps/server/package.json": "1.0.0",
    "apps/web/package.json": "1.0.0",
    "apps/mobile/package.json": "1.0.0",
    "packages/core/package.json": "1.0.0",
    "packages/locales/package.json": "1.0.0",
    appConfig: "1.0.0",
    ...overrides,
  };
  for (const [file, version] of Object.entries(versions)) {
    if (file === "appConfig") continue;
    writeFixture(dir, file, JSON.stringify({ name: file, version }));
  }
  writeFixture(
    dir,
    "apps/mobile/app.config.ts",
    `const config: ExpoConfig = {\n  name: "Hootshelf",\n  version: "${versions.appConfig}",\n};\n`,
  );
  return dir;
}

function makeDockerRepo({
  pkgNode = "26.15.0",
  pkgPnpm = "12.18.0",
  dockerNode = "26.15.0",
  dockerPnpm = "12.18.0",
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hootshelf-docker-"));
  writeFixture(
    dir,
    "package.json",
    JSON.stringify({
      packageManager: `pnpm@${pkgPnpm}`,
      devEngines: { runtime: { name: "node", version: pkgNode } },
    }),
  );
  writeFixture(
    dir,
    "Dockerfile",
    `ARG NODE_VERSION=${dockerNode}\nFROM node:\${NODE_VERSION}-trixie-slim\nRUN npm install --global pnpm@${dockerPnpm}\n`,
  );
  return dir;
}

describe("checkVersionParity", () => {
  it("passes on the repository", () => {
    const result = checkVersionParity(REPO_ROOT);
    assert.equal(result.ok, true, result.errors.join("\n"));
    const withTag = checkVersionParity(REPO_ROOT, `v${result.version}`);
    assert.equal(withTag.ok, true, withTag.errors.join("\n"));
  });

  it("fails when tag mismatches versions", () => {
    const dir = makeVersionRepo();
    try {
      const result = checkVersionParity(dir, "v1.0.1");
      assert.equal(result.ok, false);
      assert.equal(result.errors.length, 6);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails when one package or app.config.ts drifts", () => {
    const dir = makeVersionRepo({ appConfig: "0.9.9" });
    try {
      const result = checkVersionParity(dir, "v1.0.0");
      assert.equal(result.ok, false);
      assert.match(result.errors[0], /app\.config\.ts/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects non-semver tags", () => {
    const dir = makeVersionRepo();
    try {
      const result = checkVersionParity(dir, "1.0.0");
      assert.equal(result.ok, false);
      assert.match(result.errors[0], /not a valid semver release tag/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("setVersion", () => {
  it("changes only the version in the repository's files", () => {
    const dir = mkdtempSync(join(tmpdir(), "hootshelf-set-version-"));
    try {
      const files = [...PACKAGE_FILES, APP_CONFIG_FILE];
      const before = new Map(
        files.map((file) => [
          file,
          readFileSync(join(REPO_ROOT, file), "utf8"),
        ]),
      );
      for (const [file, source] of before) writeFixture(dir, file, source);
      const { version } = checkVersionParity(REPO_ROOT);

      const result = setVersion(dir, "9.8.7-rc.1");

      assert.equal(result.ok, true, result.errors.join("\n"));
      for (const [file, source] of before) {
        assert.equal(
          readFileSync(join(dir, file), "utf8"),
          source.replace(`"${version}"`, `"9.8.7-rc.1"`),
          file,
        );
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses what is not a version", () => {
    const dir = makeVersionRepo();
    try {
      assert.throws(() => setVersion(dir, "v1.0.1"), /not a version/);
      assert.equal(checkVersionParity(dir, "v1.0.0").ok, true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("checkDockerfileSync", () => {
  it("passes on the repository", () => {
    const result = checkDockerfileSync(REPO_ROOT);
    assert.equal(result.ok, true, result.errors.join("\n"));
  });

  it("fails when Dockerfile NODE_VERSION drifts", () => {
    const dir = makeDockerRepo({ dockerNode: "26.14.0" });
    try {
      const result = checkDockerfileSync(dir);
      assert.equal(result.ok, false);
      assert.match(result.errors[0], /NODE_VERSION/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails when Dockerfile pnpm version drifts", () => {
    const dir = makeDockerRepo({ dockerPnpm: "12.17.0" });
    try {
      const result = checkDockerfileSync(dir);
      assert.equal(result.ok, false);
      assert.match(result.errors[0], /pnpm/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
