import { type ConfigPlugin, withPodfile } from "expo/config-plugins";

/**
 * Readium goes to a place in a file a fixed time after the file has loaded. If
 * the page has not been drawn by then, as can happen at the first opening after
 * an install, the scroll is lost or undone and the book shows the file's start.
 * The second frame comes only once the first is on screen. The timeout is for a
 * page that gets no frames, which would stay blank.
 */
export const pageDrawn =
  "await Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise(r => setTimeout(r, 2000))])";

const fixedWait = "try? await Task.sleep(seconds: 0.2)";

/**
 * A book's own scripts never run and it loads only its own files; what a policy
 * cannot stop is blocked in the wrapper's `EPUBViewController.swift`. Readium's
 * scripts do not come from the page, so the policy does not concern them, but in
 * a book with fixed pages it calls `eval` to reach its own. Without a source
 * beside it, `'unsafe-eval'` lets none of the book's scripts start.
 */
export const chapterPolicy = [
  "default-src 'none'",
  "script-src 'unsafe-eval'",
  "style-src readium: 'unsafe-inline'",
  "img-src readium: data:",
  "font-src readium: data:",
  "media-src readium: data:",
  "frame-src readium:",
  "object-src readium:",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

const acceptRanges = '"Accept-Ranges": "bytes",';

const readiumChanges = [
  {
    what: "the wait before going to a place",
    file: "EPUBReflowableSpreadView.swift",
    from: fixedWait,
    to: `${fixedWait}; _ = try? await webView.callAsyncJavaScript("${pageDrawn}", contentWorld: .page)`,
  },
  {
    what: "the headers of a book's files",
    file: "WebViewServer.swift",
    from: acceptRanges,
    to: `${acceptRanges} "Content-Security-Policy": "${chapterPolicy}",`,
  },
];

const rubyString = (text: string) =>
  `'${text.replace(/[\\']/g, (character) => `\\${character}`)}'`;

const changeReadium = readiumChanges.flatMap(({ what, file, from, to }) => [
  `readium_file = File.join(installer.sandbox.root, 'ReadiumNavigator/Sources/Navigator/EPUB/${file}')`,
  "readium_source = File.read(readium_file)",
  `unless readium_source.include?(${rubyString(to)})`,
  `  raise ${rubyString(`withReadiumPods: ${what} not found in Readium`)} unless readium_source.include?(${rubyString(from)})`,
  "  File.chmod(0644, readium_file)",
  `  File.write(readium_file, readium_source.sub(${rubyString(from)}) { ${rubyString(to)} })`,
  "end",
]);

export function addReadiumPods(contents: string) {
  let podfile = contents;
  if (podfile.includes("readium_pods")) return podfile;
  const insertAfter = (
    anchor: RegExp,
    what: string,
    text: (indent: string) => string,
  ) => {
    if (!anchor.test(podfile)) {
      throw new Error(`withReadiumPods: ${what} not found in the Podfile`);
    }
    podfile = podfile.replace(
      anchor,
      (match, indent = "") => `${match}${text(indent)}`,
    );
  };
  insertAfter(
    /^require File\.join\(.*react_native_pods"\)\n/m,
    "the react_native_pods require",
    () => `
readium_dir = File.dirname(\`node --print "require.resolve('react-native-readium/package.json')"\`)
load File.join(readium_dir, 'scripts/readium_pods.rb')
load File.join(readium_dir, 'scripts/readium_post_install.rb')
`,
  );
  insertAfter(
    /^( *)use_expo_modules!\n/m,
    "use_expo_modules!",
    (indent) => `${indent}readium_pods\n`,
  );
  insertAfter(
    /^( *)react_native_post_install\([\s\S]*?\n\1\)\n/m,
    "the react_native_post_install call",
    (indent) =>
      ["readium_post_install(installer)", ...changeReadium]
        .map((line) => `${indent}${line}\n`)
        .join(""),
  );
  return `source 'https://github.com/readium/podspecs'\nsource 'https://cdn.cocoapods.org/'\n${podfile}`;
}

/**
 * Links the e-book reader's iOS pods: Readium's podspecs live in their own
 * source, and the wrapper brings scripts that declare the pods and fix their
 * build settings. Readium itself is changed on the way, see `readiumChanges`.
 */
export const withReadiumPods: ConfigPlugin = (config) =>
  withPodfile(config, (config) => {
    config.modResults.contents = addReadiumPods(config.modResults.contents);
    return config;
  });
