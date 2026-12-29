import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** The languages of the store pages, as CHANGELOG.md and the stores name them. */
const STORE_LANGUAGES = { English: "en-US", Deutsch: "de-DE" };
const STORE_HEADING = "App stores: ";
const GOOGLE_PLAY_LIMIT = 500;

function splitAtHeadings(markdown, level) {
  return markdown
    .replaceAll("\r\n", "\n")
    .split(new RegExp(`^${"#".repeat(level)} `, "m"))
    .slice(1)
    .map((part) => {
      const [heading, ...lines] = part.split("\n");
      return { heading: heading.trim(), text: lines.join("\n").trim() };
    });
}

/** Every version in the changelog, the newest first. */
function versions(changelog) {
  return splitAtHeadings(changelog, 2).map(({ heading, text }) => {
    const parts = splitAtHeadings(text, 3);
    const isStoreText = ({ heading }) => heading.startsWith(STORE_HEADING);
    return {
      version: heading,
      github: parts
        .filter((part) => !isStoreText(part))
        .map((part) => `## ${part.heading}\n${part.text}`)
        .join("\n\n"),
      stores: Object.fromEntries(
        parts
          .filter(isStoreText)
          .map((part) => [part.heading.slice(STORE_HEADING.length), part.text]),
      ),
    };
  });
}

function versionsFrom(changelog, version) {
  const all = versions(changelog);
  const index = all.findIndex((entry) => entry.version === version);
  if (index === -1)
    throw new Error(`CHANGELOG.md has no section "## ${version}"`);
  return all.slice(index);
}

function byLocale(textOf) {
  return Object.fromEntries(
    Object.entries(STORE_LANGUAGES)
      .map(([language, locale]) => [locale, textOf(language)])
      .filter(([, text]) => text),
  );
}

export function githubNotes(changelog, version) {
  return versionsFrom(changelog, version)[0].github;
}

/** By locale, and empty when phone users notice nothing in this version. */
export function storeTexts(changelog, version) {
  const [{ stores }] = versionsFrom(changelog, version);
  return byLocale((language) => stores[language]);
}

/** As `storeTexts`, together with the versions between it and `released`. */
export function storeTextsSince(changelog, version, released) {
  const entries = versionsFrom(changelog, version);
  const end = entries.findIndex((entry) => entry.version === released);
  const unreleased = end === -1 ? entries : entries.slice(0, end);
  return byLocale((language) =>
    unreleased
      .map(({ stores }) => stores[language])
      .filter(Boolean)
      .join("\n\n"),
  );
}

export function changelogProblems(changelog) {
  return versions(changelog).flatMap(({ version, github, stores }) => {
    const problems = github ? [] : ["nothing for the GitHub release"];
    if (Object.keys(stores).length > 0) {
      for (const language of Object.keys(STORE_LANGUAGES)) {
        const length = [...(stores[language] ?? "")].length;
        if (length === 0)
          problems.push(`the store text in ${language} is missing`);
        if (length > GOOGLE_PLAY_LIMIT)
          problems.push(
            `the store text in ${language} has ${length} characters, Google Play takes ${GOOGLE_PLAY_LIMIT}`,
          );
      }
    }
    return problems.map((problem) => `${version}: ${problem}`);
  });
}

export function readChangelog() {
  return readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [tag, googlePlayDirectory] = process.argv.slice(2);
  if (!tag) {
    console.error("Usage: pnpm release-notes <version> [Google Play folder]");
    process.exit(1);
  }
  const version = tag.replace(/^v/, "");
  if (googlePlayDirectory) {
    mkdirSync(googlePlayDirectory, { recursive: true });
    for (const [locale, text] of Object.entries(
      storeTexts(readChangelog(), version),
    ))
      writeFileSync(join(googlePlayDirectory, `whatsnew-${locale}`), text);
  } else {
    console.log(githubNotes(readChangelog(), version));
  }
}
