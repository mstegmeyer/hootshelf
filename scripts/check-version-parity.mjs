import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const PACKAGE_FILES = [
  "apps/server/package.json",
  "apps/web/package.json",
  "apps/mobile/package.json",
  "packages/core/package.json",
  "packages/locales/package.json",
];

export const APP_CONFIG_FILE = "apps/mobile/app.config.ts";
export const SEMVER_TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

function readPackageVersion(rootDir, relPath) {
  const pkg = JSON.parse(readFileSync(resolve(rootDir, relPath), "utf8"));
  if (typeof pkg.version !== "string" || !pkg.version) {
    throw new Error(`${relPath} has no version string`);
  }
  return pkg.version;
}

function readAppConfigVersion(rootDir) {
  const source = readFileSync(resolve(rootDir, APP_CONFIG_FILE), "utf8");
  const match = source.match(
    /const config:\s*ExpoConfig\s*=\s*\{[\s\S]*?\bversion:\s*["']([^"']+)["']/,
  );
  if (!match) {
    throw new Error(`Could not find config.version in ${APP_CONFIG_FILE}`);
  }
  return match[1];
}

/**
 * Verifies that all workspace package versions and mobile app.config.ts agree,
 * and (when a git tag is supplied) match that tag without its leading "v".
 */
export function checkVersionParity(rootDir, tag) {
  let expected = null;
  if (tag !== undefined) {
    const match = SEMVER_TAG.exec(tag);
    if (!match) {
      return {
        ok: false,
        errors: [
          `Tag "${tag}" is not a valid semver release tag (expected vX.Y.Z)`,
        ],
      };
    }
    expected = match[1];
  }

  const entries = [
    ...PACKAGE_FILES.map((file) => ({
      file,
      version: readPackageVersion(rootDir, file),
    })),
    { file: APP_CONFIG_FILE, version: readAppConfigVersion(rootDir) },
  ];

  const target = expected ?? entries[0].version;
  const errors = [];
  for (const { file, version } of entries) {
    if (version !== target) {
      errors.push(`${file} has version "${version}", expected "${target}"`);
    }
  }

  return { ok: errors.length === 0, version: target, errors };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const tag = process.argv[2];
  const result = checkVersionParity(process.cwd(), tag);
  if (!result.ok) {
    for (const err of result.errors) {
      console.error(`Version parity error: ${err}`);
    }
    process.exit(1);
  }
  console.log(`Version parity OK (${result.version})`);
}
