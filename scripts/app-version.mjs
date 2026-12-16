import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const RELEASE_TAG = /^refs\/tags\/v(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;
const STABLE_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;

/**
 * The version a phone app build carries. A release tag's own, without a
 * prerelease part, since the stores take only numbers. Any other build gets
 * the patch after the newest release: App Store Connect takes no builds of a
 * version that is out.
 */
export function appVersion(ref, tags) {
  if (ref.startsWith("refs/tags/")) {
    const release = RELEASE_TAG.exec(ref);
    if (!release) throw new Error(`${ref} is not a release tag like v1.2.3`);
    return release.slice(1, 4).join(".");
  }
  const [major, minor, patch] = tags
    .map((tag) => STABLE_TAG.exec(tag)?.slice(1, 4).map(Number))
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
    .at(-1) ?? [0, 0, 0];
  return `${major}.${minor}.${patch + 1}`;
}

function releaseTags() {
  return execFileSync(
    "git",
    ["ls-remote", "--tags", "--refs", "origin", "v*"],
    {
      encoding: "utf8",
    },
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("refs/tags/")[1]);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const ref = process.env.GITHUB_REF ?? "";
  console.log(
    appVersion(ref, ref.startsWith("refs/tags/") ? [] : releaseTags()),
  );
}
