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

const waitForPage = [
  "readium_view = File.join(installer.sandbox.root, 'ReadiumNavigator/Sources/Navigator/EPUB/EPUBReflowableSpreadView.swift')",
  "readium_source = File.read(readium_view)",
  `unless readium_source.include?('${pageDrawn}')`,
  `  raise 'withReadiumPods: the wait before going to a place not found in Readium' unless readium_source.include?('${fixedWait}')`,
  "  File.chmod(0644, readium_view)",
  `  File.write(readium_view, readium_source.sub('${fixedWait}', '${fixedWait}; _ = try? await webView.callAsyncJavaScript("${pageDrawn}", contentWorld: .page)'))`,
  "end",
];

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
      ["readium_post_install(installer)", ...waitForPage]
        .map((line) => `${indent}${line}\n`)
        .join(""),
  );
  return `source 'https://github.com/readium/podspecs'\nsource 'https://cdn.cocoapods.org/'\n${podfile}`;
}

/**
 * Links the e-book reader's iOS pods: Readium's podspecs live in their own
 * source, and the wrapper brings scripts that declare the pods and fix their
 * build settings. Readium is made to wait for a page to be drawn on the way, see
 * `pageDrawn`.
 */
export const withReadiumPods: ConfigPlugin = (config) =>
  withPodfile(config, (config) => {
    config.modResults.contents = addReadiumPods(config.modResults.contents);
    return config;
  });
