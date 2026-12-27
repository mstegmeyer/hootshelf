import { execFileSync } from "node:child_process";
import {
  existsSync,
  globSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { speechModels } from "../apps/web/src/features/transcripts/speech-models.ts";
import { softwareOf } from "../packages/core/src/third-party.ts";
import {
  closedSource,
  fitting,
  insideReactNative,
  known,
} from "../third-party/known.mjs";

const root = resolve(import.meta.dirname, "..");
const texts = join(root, "third-party");
const mobile = join(root, "apps/mobile");

const read = (file) => readFileSync(file, "utf8");
const readJson = (file) => JSON.parse(read(file));
const run = (cwd, command, args) =>
  execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 2 ** 28,
    stdio: ["ignore", "pipe", "inherit"],
  });

const byName = (a, b) =>
  a.name.localeCompare(b.name, "en") ||
  a.license.localeCompare(b.license, "en");

/** The npm package that a file of a source map belongs to, with its folder. */
export function packageOf(source) {
  const match =
    /^(.*?)((?:node_modules\/\.pnpm\/.*)?node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(
      source,
    );
  return match && { name: match[3], folder: match[2] };
}

/** SPDX's name for a licence as a POM or a package.json writes it. */
export function licenseId(name) {
  if (closedSource.has(name)) return name;
  if (/apache/i.test(name) && !/ (AND|OR) /.test(name)) return "Apache-2.0";
  if (/^(the )?mit( license)?$/i.test(name)) return "MIT";
  if (/^bsd[- ]3-clause/i.test(name)) return "BSD-3-Clause";
  if (/^(bsd[- ]2-clause|simplified bsd)/i.test(name)) return "BSD-2-Clause";
  return name.replace(/^\((.*)\)$/, "$1");
}

/** `group:artifact:version` of every library in the output of Gradle's `dependencies`. */
export function gradleArtifacts(output) {
  const found = new Set();
  for (const line of output.split("\n")) {
    const match =
      /^[ |+\\-]*--- ([\w.-]+):([\w.-]+)(?::(\{[^}]*\}|[^ ]+))?(?: -> ([^ ]+))?/.exec(
        line,
      );
    if (!match) continue;
    const [, group, artifact, asked, chosen] = match;
    if (chosen?.includes(":")) found.add(chosen);
    else found.add(`${group}:${artifact}:${chosen ?? asked}`);
  }
  return [...found].sort();
}

/** Stops at a licence nobody has compared with AGPL-3.0 yet. */
export function checkLicenses(entries) {
  const unknown = entries.filter(
    ({ license, closed, url }) =>
      !closed &&
      url !== known["Alpine Linux"].url &&
      !license.split(/ (?:AND|OR) /).every((id) => fitting.has(id)),
  );
  if (unknown.length === 0) return;
  throw new Error(
    `Check whether these fit AGPL-3.0, then add them to third-party/known.mjs:\n${unknown
      .map(({ name, license }) => `  ${name}: ${license}`)
      .join("\n")}`,
  );
}

/** The entries with each text only once, sorted so that a change stays small. */
export function toNotices(entries) {
  const notices = new Map();
  const seen = new Set();
  for (const { name, url, ...notice } of [...entries].sort(byName)) {
    if (seen.has(`${name} ${notice.license}`)) continue;
    seen.add(`${name} ${notice.license}`);
    const key = JSON.stringify(notice);
    const same = notices.get(key) ?? { ...notice, packages: [] };
    same.packages.push({ name, url });
    notices.set(key, same);
  }
  return [...notices.values()];
}

function standardText(license, holder) {
  return license
    .split(/ (?:AND|OR) /)
    .map((id) =>
      read(join(texts, "standard", `${id}.txt`))
        .trim()
        .replace(/<year> <(copyright holders|owner)>/, holder),
    )
    .join("\n\n");
}

function knownEntry(name, shown = name) {
  const entry = known[name];
  if (!entry) {
    throw new Error(`Add ${name} to third-party/known.mjs, with its licence`);
  }
  const file = join(texts, `${entry.file ?? name}.txt`);
  return {
    name: shown,
    url: entry.url,
    license: entry.license,
    ...(existsSync(file) && { text: read(file).trim() }),
  };
}

function npmEntry({ name, folder }) {
  if (known[name]) return knownEntry(name);
  const { license, author } = readJson(join(root, folder, "package.json"));
  if (typeof license !== "string") throw new Error(`${name} names no licence`);
  const id = licenseId(license);
  const files = readdirSync(join(root, folder), { withFileTypes: true })
    .filter(
      (it) => it.isFile() && /^(licen[cs]e|copying|notice)/i.test(it.name),
    )
    .map((it) => it.name)
    .sort();
  const holder = (author?.name ?? author)?.replace(/ *[<(].*/, "");
  return {
    name,
    url: `https://www.npmjs.com/package/${name}`,
    license: id,
    text:
      files.length > 0
        ? files
            .map((file) => read(join(root, folder, file)).trim())
            .join("\n\n")
        : standardText(id, holder || `the authors of ${name}`),
  };
}

/** Finds a package that no source map names, as pnpm has stored it. */
function installed(name) {
  const [folder] = globSync(
    `node_modules/.pnpm/${name.replace("/", "+")}@*/node_modules/${name}`,
    { cwd: root },
  ).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  if (!folder) throw new Error(`${name} is not installed`);
  return { name, folder };
}

/** What an app names in `dependencies` ships, even if it is a font or native. */
const declared = (app) =>
  Object.entries(readJson(join(root, "apps", app, "package.json")).dependencies)
    .filter(([, version]) => !version.startsWith("workspace:"))
    .map(([name]) => installed(name));

function bundled(maps) {
  const packages = new Map();
  for (const map of maps) {
    const sources =
      map.sections?.flatMap((section) => section.map.sources) ?? map.sources;
    for (const source of sources) {
      const found = packageOf(source);
      if (found) packages.set(found.name, found);
    }
  }
  return [...packages.values()];
}

const npmEntries = (packages) =>
  [...new Map(packages.map((it) => [it.name, it])).values()].map(npmEntry);

function inTemporaryFolder(work) {
  const folder = mkdtempSync(join(tmpdir(), "hootshelf-third-party-"));
  try {
    return work(folder);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

const mapsIn = (folder) =>
  globSync("**/*.map", { cwd: folder }).map((file) =>
    readJson(join(folder, file)),
  );

function web() {
  const maps = inTemporaryFolder((folder) => {
    run(join(root, "apps/web"), "pnpm", [
      ..."exec vite build --sourcemap --logLevel error --emptyOutDir --outDir".split(
        " ",
      ),
      folder,
    ]);
    return mapsIn(folder);
  });
  const earshot = join(root, "apps/web/src/features/transcripts/earshot");
  const [, ...notices] = read(join(earshot, "README.md")).split(/^## /m);
  return [
    ...npmEntries([
      ...bundled(maps),
      ...declared("web"),
      // Its styles and Vite's loader are in the build without a source map.
      installed("tailwindcss"),
      installed("vite"),
    ]),
    {
      name: "Earshot",
      url: "https://github.com/rjwittams/earshot",
      license: "Apache-2.0",
      text: read(join(earshot, "LICENSE")).trim(),
    },
    ...notices.map((notice) => {
      const [, name, address, text] =
        /^(\S+) \((.+)\)\n+```\n([\s\S]+?)\n```/.exec(notice);
      return { name, url: `https://${address}`, license: "MIT", text };
    }),
  ];
}

/** The table of sharp-libvips' README as lines, `name: licence (address)`. */
export const withoutTable = (markdown) =>
  markdown
    .replace(/^\| Library .*\n\|-.*\n/m, "")
    .replace(/^\| (\S+) +\| (.+?) +\|$/gm, "$1: $2")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .trim();

async function server() {
  const folder = join(root, "apps/server");
  const load = async (file) => import(pathToFileURL(file).href);
  const { rolldown } = await load(
    createRequire(join(folder, "package.json")).resolve("rolldown"),
  );
  const { default: configs } = await load(join(folder, "rolldown.config.ts"));
  const maps = [];
  for (const { output, ...input } of configs) {
    const bundle = await rolldown({ ...input, cwd: folder });
    const built = await bundle.generate({ ...output, sourcemap: true });
    maps.push(...built.output.flatMap((it) => (it.map ? [it.map] : [])));
    await bundle.close();
  }

  const beside = JSON.parse(
    run(folder, "pnpm", ["licenses", "list", "--prod", "--json"]),
  );
  const native = Object.values(beside)
    .flat()
    .map(({ name, paths }) => ({
      name,
      folder: paths[0].slice(root.length + 1),
    }));
  return [
    ...npmEntries([...bundled(maps), ...native]).map((entry) => {
      const library = /^@img\/(sharp-libvips|sharp)-/.exec(entry.name)?.[1];
      if (!library) return entry;
      // One package per platform; the list is the same on all of them.
      return {
        ...entry,
        name: library,
        url: `https://www.npmjs.com/package/${library === "sharp" ? "sharp" : "@img/sharp-libvips-linuxmusl-x64"}`,
        ...(library === "sharp-libvips" && {
          text: `${withoutTable(
            read(join(root, installed(entry.name).folder, "README.md")).split(
              "## Licensing",
            )[1],
          )}\n\n${entry.text}`,
        }),
      };
    }),
    knownEntry("SQLite"),
    knownEntry("Node.js"),
    knownEntry("Alpine Linux"),
  ];
}

/** The app's JavaScript, and the packages whose native code is linked. */
function phonePackages(platform) {
  const maps = inTemporaryFolder((folder) => {
    run(mobile, "pnpm", [
      ..."exec expo export:embed --dev false --entry-file index.js".split(" "),
      ...["--platform", platform],
      ...["--bundle-output", join(folder, "bundle.js")],
      ...["--sourcemap-output", join(folder, "bundle.map")],
    ]);
    return mapsIn(folder);
  });
  const autolinking = (command) =>
    JSON.parse(
      run(mobile, "pnpm", [
        ...["exec", "expo-modules-autolinking", command],
        ...["--json", "--platform", platform],
      ]),
    );
  const own = readdirSync(join(mobile, "modules"));
  const linked = [
    ...Object.keys(autolinking("react-native-config").dependencies),
    ...autolinking("resolve").modules.map((it) => it.packageName),
  ].filter((name) => !own.includes(name));
  return npmEntries([
    ...bundled(maps),
    ...declared("mobile"),
    ...linked.map(installed),
  ]);
}

/** Needs the project that `expo prebuild --platform ios` generates, with its pods. */
function ios() {
  const pods = join(mobile, "ios/Pods");
  const lock = read(join(pods, "Manifest.lock"));
  const names = [
    ...lock.split("\nDEPENDENCIES:")[0].matchAll(/^ {2}- "?([^\s/"]+)/gm),
  ].map(([, name]) => name);
  const local = new Set(
    [
      ...lock.matchAll(
        /^ {2}(\S+):\n {4}:p(?:ath|odspec): "?(?!build\/rndeps-facades|.*\/hermes-engine\.podspec)/gm,
      ),
    ].map(([, name]) => name),
  );
  const frameworks = globSync("*/*.xcframework", { cwd: pods })
    .filter((file) => !local.has(basename(file, ".xcframework")))
    .map((file) => basename(file, ".xcframework"))
    // React Native's own, which is on the list as react-native.
    .filter((name) => name !== "React");
  const acknowledged = new Map(
    JSON.parse(
      run(pods, "plutil", [
        ...["-convert", "json", "-o", "-"],
        "Target Support Files/Pods-Hootshelf/Pods-Hootshelf-acknowledgements.plist",
      ]),
    ).PreferenceSpecifiers.map((it) => [it.Title, it]),
  );
  const podEntry = (name) => {
    const own = acknowledged.get(name);
    if (!own) return knownEntry(name);
    return {
      name,
      url: known[name]?.url ?? `https://cocoapods.org/pods/${name}`,
      license: known[name]?.license ?? licenseId(own.License),
      text: own.FooterText.trim(),
    };
  };
  const foreign = [
    ...new Set([...names.filter((name) => !local.has(name)), ...frameworks]),
  ];
  return [
    ...phonePackages("ios"),
    ...foreign.map(podEntry),
    // Built into SDWebImageWebPCoder.
    knownEntry("libwebp"),
    knownEntry("SQLite"),
  ];
}

/** Needs the project that `expo prebuild --platform android` generates. */
function android() {
  const output = run(join(mobile, "android"), "pnpm", [
    ..."exec ./gradlew --quiet :app:dependencies --configuration releaseRuntimeClasspath".split(
      " ",
    ),
  ]);
  const cache = join(
    process.env.GRADLE_USER_HOME ?? join(homedir(), ".gradle"),
    "caches/modules-2/files-2.1",
  );
  const pom = (group, artifact, version) => {
    const [file] = globSync("*/*.pom", {
      cwd: join(cache, group, artifact, version),
    });
    return file && read(join(cache, group, artifact, version, file));
  };
  const tag = (xml, name) =>
    new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`).exec(xml)?.[1];
  const block = (xml, name) =>
    new RegExp(`<${name}>[\\s\\S]*?</${name}>`).exec(xml)?.[0] ?? "";
  const withLicense = (xml) => {
    if (!xml || block(xml, "licenses")) return xml;
    const parent = block(xml, "parent");
    return (
      parent &&
      withLicense(
        pom(
          ...["groupId", "artifactId", "version"].map((it) => tag(parent, it)),
        ),
      )
    );
  };

  const libraries = gradleArtifacts(output).flatMap((id) => {
    const [group, artifact, version] = id.split(":");
    // Expo's modules come from their npm packages, which are on the list.
    if (/^(expo\.modules|host\.exp\.exponent)/.test(group)) return [];
    const own = [`${group}:${artifact}`, group].find((name) => known[name]);
    if (own) return [knownEntry(own, group)];

    const xml = withLicense(pom(group, artifact, version));
    const licenses = xml
      ? [...block(xml, "licenses").matchAll(/<license>[\s\S]*?<\/license>/g)]
      : [];
    if (licenses.length === 0) throw new Error(`${id} names no licence`);
    const name = tag(licenses[0][0], "name");
    if (closedSource.has(name)) {
      return [
        {
          name: group,
          url: tag(licenses[0][0], "url"),
          license: name,
          closed: true,
        },
      ];
    }
    const license = [
      ...new Set(licenses.map(([it]) => licenseId(tag(it, "name")))),
    ].join(" AND ");
    const holder =
      tag(block(xml, "organization"), "name") ??
      tag(block(xml, "developer"), "name") ??
      `the authors of ${group}`;
    return [
      {
        name: group,
        url: `https://mvnrepository.com/artifact/${group}`,
        license,
        text: standardText(license, holder),
      },
    ];
  });
  return [
    ...phonePackages("android"),
    ...libraries,
    ...insideReactNative.map((name) => knownEntry(name)),
    knownEntry("SQLite"),
  ];
}

const parts = {
  web: { title: "Web app", collect: web },
  server: { title: "Server and Docker image", collect: server },
  ios: { title: "iPhone app", collect: ios },
  android: { title: "Android app", collect: android },
};

const listOf = (part) =>
  join(
    root,
    "apps",
    part === "web" || part === "server" ? "web" : "mobile",
    `src/features/third-party/${part}.json`,
  );

function overview() {
  const sections = Object.entries(parts).map(([part, { title }]) => {
    const rows = softwareOf(readJson(listOf(part))).map(
      ({ name, url, license, closed }) =>
        `- [${name}](${url}): ${license}${closed ? " (**not open source**)" : ""}`,
    );
    return `## ${title}\n\n${rows.join("\n")}`;
  });
  const models = speechModels.map(
    ({ name, maker, converter, repository, license }) =>
      `- [${name}](${maker.url}) by ${maker.name}, [converted](https://huggingface.co/${repository}) by ${converter}: ${license}`,
  );
  return `# Third-party software

What Hootshelf's apps and its server contain that others made. The full licence
texts are in the apps: under "Settings" on the web and under "More" on the phone.

This file is generated by \`pnpm third-party\`, see
[CONTRIBUTING.md](CONTRIBUTING.md#third-party-software).

${sections.join("\n\n")}

## Speech models

Downloaded by the browser when someone transcribes an audiobook, see
[who made it](wiki/Transcripts.md#who-made-it).

${models.join("\n")}
`;
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const asked = process.argv.slice(2);
  const wrong = asked.find((part) => !parts[part]);
  if (wrong) throw new Error(`${wrong} is none of ${Object.keys(parts)}`);
  for (const part of asked.length > 0 ? asked : Object.keys(parts)) {
    const entries = await parts[part].collect();
    checkLicenses(entries);
    writeFileSync(
      listOf(part),
      `${JSON.stringify(toNotices(entries), null, 2)}\n`,
    );
  }
  writeFileSync(join(root, "THIRD-PARTY.md"), overview());
}
