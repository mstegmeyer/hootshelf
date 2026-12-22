import { type ConfigPlugin, withPodfile } from "expo/config-plugins";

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
    (indent) => `${indent}readium_post_install(installer)\n`,
  );
  return `source 'https://github.com/readium/podspecs'\nsource 'https://cdn.cocoapods.org/'\n${podfile}`;
}

/**
 * Links the e-book reader's iOS pods: Readium's podspecs live in their own
 * source, and the wrapper brings scripts that declare the pods and fix their
 * build settings.
 */
export const withReadiumPods: ConfigPlugin = (config) =>
  withPodfile(config, (config) => {
    config.modResults.contents = addReadiumPods(config.modResults.contents);
    return config;
  });
