import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { appVersion } from "./app-version.mjs";
import { checkDockerfileSync } from "./check-dockerfile-sync.mjs";
import { releaseBlocker } from "./release-gate.mjs";
import {
  checkLicenses,
  gradleArtifacts,
  licenseId,
  packageOf,
  toNotices,
  withoutTable,
} from "./third-party.mjs";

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

describe("releaseBlocker", () => {
  const run = { html_url: "https://github.com/example/actions/runs/1" };
  const passed = ["lint", "test", "docker", "migrations", "e2e"].map(
    (name) => ({ name, status: "completed", conclusion: "success" }),
  );
  const onMain = [
    ...passed,
    { name: "api", status: "completed", conclusion: "skipped" },
  ];

  it("lets a commit through when CI passed on main", () => {
    assert.equal(releaseBlocker(run, onMain), undefined);
  });

  for (const [state, job] of [
    ["queued", { status: "queued", conclusion: null }],
    ["in_progress", { status: "in_progress", conclusion: null }],
    ["cancelled", { status: "completed", conclusion: "cancelled" }],
    ["skipped", { status: "completed", conclusion: "skipped" }],
    ["failure", { status: "completed", conclusion: "failure" }],
  ]) {
    it(`names a check that is ${state}`, () => {
      const jobs = onMain.map((it) =>
        it.name === "e2e" ? { name: "e2e", ...job } : it,
      );
      const blocker = releaseBlocker(run, jobs);
      assert.ok(blocker.includes(`on this commit: e2e (${state}). Once`));
      assert.ok(blocker.includes(run.html_url));
    });
  }

  it("names a check that has not started", () => {
    const jobs = onMain.filter(({ name }) => name !== "migrations");
    assert.match(releaseBlocker(run, jobs), /: migrations \(missing\)\./);
  });

  it("refuses a commit without a CI run on main", () => {
    assert.match(releaseBlocker(undefined, []), /has not run on main/);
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

describe("the list of third-party software", () => {
  const entry = (name, license, more) => ({ name, url: "", license, ...more });

  it("finds the package of a file in a source map", () => {
    const folder = "node_modules/.pnpm/@scope+a@1.0.0/node_modules/@scope/a";
    assert.deepEqual(packageOf(`../../../${folder}/dist/index.js`), {
      name: "@scope/a",
      folder,
    });
    assert.equal(packageOf("../src/main.tsx"), null);
  });

  it("reads the libraries that Gradle chose", () => {
    const output = `
+--- project :expo
|    +--- com.squareup.okio:okio:3.0.0 -> 3.9.0 (*)
|    +--- org.jetbrains.kotlin:kotlin-stdlib:{prefer 2.1.0} -> 2.4.20 (c)
|    \\--- old.group:old:1.0 -> new.group:new:2.0
\\--- com.squareup.okio:okio:3.9.0`;
    assert.deepEqual(gradleArtifacts(output), [
      "com.squareup.okio:okio:3.9.0",
      "new.group:new:2.0",
      "org.jetbrains.kotlin:kotlin-stdlib:2.4.20",
    ]);
  });

  it("gives a licence the name SPDX has for it", () => {
    for (const [written, id] of [
      ["The Apache Software License, Version 2.0", "Apache-2.0"],
      ["The MIT License", "MIT"],
      ["BSD-3-Clause license", "BSD-3-Clause"],
      ["Simplified BSD License", "BSD-2-Clause"],
      ["(MIT OR Apache-2.0)", "MIT OR Apache-2.0"],
      ["ML Kit Terms of Service", "ML Kit Terms of Service"],
    ]) {
      assert.equal(licenseId(written), id);
    }
  });

  it("stops at a licence that was not compared with AGPL-3.0", () => {
    checkLicenses([
      entry("a", "MIT AND OFL-1.1"),
      entry("b", "ML Kit Terms of Service", { closed: true }),
    ]);
    assert.throws(
      () => checkLicenses([entry("c", "MIT AND BUSL-1.1")]),
      /c: MIT AND BUSL-1\.1/,
    );
  });

  it("holds a text once for all software that shares it", () => {
    const notices = toNotices([
      entry("b", "MIT", { text: "one" }),
      entry("c", "MIT", { text: "two" }),
      entry("a", "MIT", { text: "one" }),
      entry("a", "MIT", { text: "one" }),
    ]);
    assert.deepEqual(
      notices.map((it) => [it.text, it.packages.map(({ name }) => name)]),
      [
        ["one", ["a", "b"]],
        ["two", ["c"]],
      ],
    );
  });

  it("writes the libraries inside sharp's as lines", () => {
    assert.equal(
      withoutTable(`
Used under these licenses:

| Library | Used under the terms of                  |
|---------|------------------------------------------|
| cgif    | MIT License                              |
| zlib-ng | [zlib License](https://example.com/zlib) |
`),
      `Used under these licenses:

cgif: MIT License
zlib-ng: zlib License (https://example.com/zlib)`,
    );
  });
});
