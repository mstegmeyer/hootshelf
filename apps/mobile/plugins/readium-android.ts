import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type AndroidConfig,
  type ConfigPlugin,
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
  withSettingsGradle,
} from "expo/config-plugins";

// Kept whole in the release build: the wrapper creates its view model by
// reflection, and Nitro and Readium's pages reach classes by name.
const readiumKeepRules = `
# react-native-readium (withReadiumAndroid in app.config.ts)
-keep class com.reactnativereadium.** { *; }
-keep class com.margelo.nitro.** { *; }
-keep class org.readium.** { *; }
`;

// pnpm links the package into node_modules, and its real folder name holds an
// "=" (patch_hash=...). Two tools of the build each break on one of the two
// paths: AGP's layout processing (the wrapper turns on view binding) rejects
// the linked path, and Prefab's command line reads any argument with "=" as an
// option. So the library is built from its real path with its build folder
// elsewhere, which is where Prefab's arguments point.
const readiumProjectDirFix = `
gradle.settingsEvaluated {
  def readium = project(':react-native-readium')
  readium.projectDir = readium.projectDir.canonicalFile
}
gradle.beforeProject { p ->
  if (p.path == ':react-native-readium') {
    p.layout.buildDirectory = new File(rootDir, "build/react-native-readium")
  }
}
`;

export function setReadiumProperties(
  items: AndroidConfig.Properties.PropertiesItem[],
) {
  const settings = {
    "android.kotlinVersion": "2.3.20",
    // R8 over Readium's libraries runs out of the default 512 MB of Metaspace.
    "org.gradle.jvmargs": "-Xmx4096m -XX:MaxMetaspaceSize=1024m",
  };
  const kept = items.filter(
    (item) => item.type !== "property" || !(item.key in settings),
  );
  for (const [key, value] of Object.entries(settings)) {
    kept.push({ type: "property", key, value });
  }
  return kept;
}

export function addDesugaring(contents: string) {
  let gradle = contents;
  if (gradle.includes("coreLibraryDesugaring")) return gradle;
  const insertAfter = (anchor: RegExp, what: string, text: string) => {
    if (!anchor.test(gradle)) {
      throw new Error(
        `withReadiumAndroid: ${what} not found in app/build.gradle`,
      );
    }
    gradle = gradle.replace(anchor, (match) => `${match}${text}`);
  };
  insertAfter(
    /^android \{\n/m,
    "the android block",
    "    compileOptions {\n        coreLibraryDesugaringEnabled = true\n    }\n",
  );
  insertAfter(
    /^dependencies \{\n/m,
    "the dependencies block",
    '    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")\n',
  );
  return gradle;
}

export function addProjectDirFix(settings: string) {
  return settings.includes(readiumProjectDirFix)
    ? settings
    : `${settings}${readiumProjectDirFix}`;
}

export function addKeepRules(rules: string) {
  return rules.includes("org.readium") ? rules : `${rules}${readiumKeepRules}`;
}

/**
 * Builds the e-book reader on Android: Readium's Kotlin libraries need Kotlin
 * 2.3.20 and core library desugaring (the wrapper's and Readium's install
 * notes), and R8 must keep what is reached by name.
 */
export const withReadiumAndroid: ConfigPlugin = (config) => {
  config = withGradleProperties(config, (config) => {
    config.modResults = setReadiumProperties(config.modResults);
    return config;
  });
  config = withAppBuildGradle(config, (config) => {
    config.modResults.contents = addDesugaring(config.modResults.contents);
    return config;
  });
  config = withSettingsGradle(config, (config) => {
    config.modResults.contents = addProjectDirFix(config.modResults.contents);
    return config;
  });
  return withDangerousMod(config, [
    "android",
    (config) => {
      const file = join(
        config.modRequest.platformProjectRoot,
        "app/proguard-rules.pro",
      );
      writeFileSync(file, addKeepRules(readFileSync(file, "utf8")));
      return config;
    },
  ]);
};
