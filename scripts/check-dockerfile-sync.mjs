import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Verifies that Dockerfile's NODE_VERSION and global pnpm install match
 * devEngines.runtime.version and packageManager in the root package.json.
 */
export function checkDockerfileSync(rootDir) {
  const pkg = JSON.parse(
    readFileSync(resolve(rootDir, "package.json"), "utf8"),
  );
  const dockerfile = readFileSync(resolve(rootDir, "Dockerfile"), "utf8");

  const errors = [];

  const expectedNode = pkg.devEngines?.runtime?.version;
  if (typeof expectedNode !== "string" || !expectedNode) {
    errors.push("package.json is missing devEngines.runtime.version");
  }

  const pmMatch =
    typeof pkg.packageManager === "string"
      ? /^pnpm@([^\s+]+)/.exec(pkg.packageManager)
      : null;
  const expectedPnpm = pmMatch?.[1];
  if (!expectedPnpm) {
    errors.push("package.json is missing packageManager pnpm@<version>");
  }

  const dockerNodeMatch = /^ARG\s+NODE_VERSION=([^\s]+)/m.exec(dockerfile);
  const dockerNode = dockerNodeMatch?.[1];
  if (!dockerNode) {
    errors.push("Dockerfile is missing ARG NODE_VERSION=<version>");
  } else if (expectedNode && dockerNode !== expectedNode) {
    errors.push(
      `Dockerfile NODE_VERSION (${dockerNode}) does not match package.json devEngines.runtime.version (${expectedNode})`,
    );
  }

  const dockerPnpmMatch = /\bpnpm@([^\s\\&;]+)/.exec(dockerfile);
  const dockerPnpm = dockerPnpmMatch?.[1];
  if (!dockerPnpm) {
    errors.push("Dockerfile is missing pnpm@<version>");
  } else if (expectedPnpm && dockerPnpm !== expectedPnpm) {
    errors.push(
      `Dockerfile pnpm (${dockerPnpm}) does not match package.json packageManager (${expectedPnpm})`,
    );
  }

  return {
    ok: errors.length === 0,
    node: expectedNode,
    pnpm: expectedPnpm,
    errors,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const result = checkDockerfileSync(process.cwd());
  if (!result.ok) {
    for (const err of result.errors) {
      console.error(`Dockerfile sync error: ${err}`);
    }
    process.exit(1);
  }
  console.log(`Dockerfile sync OK (node=${result.node}, pnpm=${result.pnpm})`);
}
