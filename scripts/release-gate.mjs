import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// The checks that main requires, but for `api`: it compares a pull request
// with its base, so ci.yml skips it on main and it has no result there.
const REQUIRED_CHECKS = ["lint", "test", "docker", "migrations", "e2e"];

/**
 * Why a commit must not be released, or undefined if it may be. `run` is the
 * commit's CI run on main and `jobs` are those of the run's latest attempt.
 */
export function releaseBlocker(run, jobs) {
  if (!run) {
    return "CI has not run on main for this commit. Tag a commit of main that CI passed on.";
  }
  const open = REQUIRED_CHECKS.map((name) => {
    const job = jobs.find((job) => job.name === name);
    return { name, state: job ? (job.conclusion ?? job.status) : "missing" };
  }).filter(({ state }) => state !== "success");
  if (open.length === 0) return undefined;
  const checks = open.map(({ name, state }) => `${name} (${state})`).join(", ");
  return `These CI checks have not passed on this commit: ${checks}. Once ${run.html_url} is green, rerun the failed job of the release. If the commit needs a fix, delete the tag and tag the fixed commit.`;
}

function actionsApi(path) {
  return JSON.parse(
    execFileSync("gh", ["api", `repos/{owner}/{repo}/actions/${path}`], {
      encoding: "utf8",
    }),
  );
}

// Asked of ci.yml's own runs rather than of the commit's checks, where any
// workflow or branch can report a check of the same name.
function ciRun(sha) {
  return actionsApi(
    `workflows/ci.yml/runs?head_sha=${sha}&branch=main&event=push`,
  ).workflow_runs.sort((a, b) => b.run_number - a.run_number)[0];
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const sha = execFileSync(
    "git",
    ["rev-parse", "--verify", `${process.argv[2] ?? "HEAD"}^{commit}`],
    { encoding: "utf8" },
  ).trim();
  const run = ciRun(sha);
  const jobs = run
    ? actionsApi(`runs/${run.id}/jobs?filter=latest&per_page=100`).jobs
    : [];
  const blocker = releaseBlocker(run, jobs);
  if (blocker) {
    console.error(`::error::${sha} is not released. ${blocker}`);
    process.exit(1);
  }
  console.log(`CI passed on ${sha}: ${run.html_url}`);
}
