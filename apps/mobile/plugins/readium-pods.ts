import { type ConfigPlugin, withPodfile } from "expo/config-plugins";

/**
 * Readium rounds a place in a file to a whole screen by a width that it learns
 * a frame after the file has loaded, but goes to the place after a fixed time.
 * When that frame is late, as at the first opening after an install, the width
 * is still 0 and the book shows the file's start. Read when it is needed, as
 * Readium does after 4.0.0-alpha.3 (readium/swift-toolkit#947), it is right.
 */
export const screenRounding = {
  shipped: "return e-e%O}",
  live: "return e-e%window.innerWidth}",
};

const fixScreenRounding = [
  "readium_script = File.join(installer.sandbox.root, 'ReadiumNavigator/Sources/Navigator/EPUB/Assets/Static/scripts/readium-reflowable.js')",
  "readium_source = File.read(readium_script)",
  `unless readium_source.include?('${screenRounding.live}')`,
  `  raise 'withReadiumPods: the rounding to a screen not found in Readium' unless readium_source.include?('${screenRounding.shipped}')`,
  "  File.chmod(0644, readium_script)",
  `  File.write(readium_script, readium_source.sub('${screenRounding.shipped}', '${screenRounding.live}'))`,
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
      ["readium_post_install(installer)", ...fixScreenRounding]
        .map((line) => `${indent}${line}\n`)
        .join(""),
  );
  return `source 'https://github.com/readium/podspecs'\nsource 'https://cdn.cocoapods.org/'\n${podfile}`;
}

/**
 * Links the e-book reader's iOS pods: Readium's podspecs live in their own
 * source, and the wrapper brings scripts that declare the pods and fix their
 * build settings. Readium's own script is put right on the way, see
 * `screenRounding`.
 */
export const withReadiumPods: ConfigPlugin = (config) =>
  withPodfile(config, (config) => {
    config.modResults.contents = addReadiumPods(config.modResults.contents);
    return config;
  });
