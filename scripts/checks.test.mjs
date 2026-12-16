import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { appVersion } from "./app-version.mjs";
import { checkDockerfileSync } from "./check-dockerfile-sync.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

function writeFixture(root, relPath, content) {
  const full = join(root, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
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

describe("appVersion", () => {
  it("takes a release tag's version without its prerelease part", () => {
    assert.equal(appVersion("refs/tags/v0.5.3", []), "0.5.3");
    assert.equal(appVersion("refs/tags/v1.0.0-rc.2", []), "1.0.0");
  });

  it("gives other builds the patch after the newest release", () => {
    const tags = ["v0.5.10", "v0.5.9", "v0.6.0-rc.1", "v0.4.20"];
    assert.equal(appVersion("refs/heads/main", tags), "0.5.11");
    assert.equal(appVersion("refs/heads/main", []), "0.0.1");
  });

  it("refuses a tag that is not a release", () => {
    assert.throws(() => appVersion("refs/tags/v1.2", []), /not a release tag/);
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
