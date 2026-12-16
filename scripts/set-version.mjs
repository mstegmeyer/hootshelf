import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  APP_CONFIG_FILE,
  checkVersionParity,
  PACKAGE_FILES,
  SEMVER_TAG,
} from "./check-version-parity.mjs";

const PACKAGE_VERSION = /("version":\s*")[^"]*(")/;
const APP_CONFIG_VERSION =
  /(const config:\s*ExpoConfig\s*=\s*\{[\s\S]*?\bversion:\s*["'])[^"']*(["'])/;

function replaceVersion(rootDir, relPath, pattern, version) {
  const path = resolve(rootDir, relPath);
  const source = readFileSync(path, "utf8");
  if (!pattern.test(source)) {
    throw new Error(`Could not find the version in ${relPath}`);
  }
  writeFileSync(path, source.replace(pattern, `$1${version}$2`));
}

/**
 * Writes the version into every file that check-version-parity.mjs compares.
 */
export function setVersion(rootDir, version) {
  if (!SEMVER_TAG.test(`v${version}`)) {
    throw new Error(`"${version}" is not a version like 1.2.3`);
  }
  for (const file of PACKAGE_FILES) {
    replaceVersion(rootDir, file, PACKAGE_VERSION, version);
  }
  replaceVersion(rootDir, APP_CONFIG_FILE, APP_CONFIG_VERSION, version);
  return checkVersionParity(rootDir, `v${version}`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const result = setVersion(process.cwd(), process.argv[2] ?? "");
    if (!result.ok) throw new Error(result.errors.join("\n"));
    console.log(`Version set to ${result.version}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
