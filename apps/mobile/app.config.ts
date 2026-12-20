import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExpoConfig } from "expo/config";
import {
  AndroidConfig,
  type ConfigPlugin,
  IOSConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidManifest,
  withAndroidStyles,
  withAppBuildGradle,
  withDangerousMod,
  withEntitlementsPlist,
  withGradleProperties,
  withInfoPlist,
  withMainActivity,
  withPodfile,
  withSettingsGradle,
  withXcodeProject,
} from "expo/config-plugins";
import { darkColors, lightColors } from "./src/theme.ts";

/**
 * Makes the accent the app's tint, which iOS gives its prominent controls such
 * as a sheet's "Done" button, the way Xcode's templates do: as the asset
 * catalog's accent colour, with its dark variant for the dark appearance.
 */
const withAccentColor: ConfigPlugin<{ light: string; dark: string }> = (
  config,
  accent,
) => {
  const name = "AccentColor";
  const color = (hex: string) => {
    const [red, green, blue] = [1, 3, 5].map(
      (at) => `0x${hex.slice(at, at + 2)}`,
    );
    return {
      "color-space": "srgb",
      components: { red, green, blue, alpha: "1.000" },
    };
  };
  config = withDangerousMod(config, [
    "ios",
    (config) => {
      const folder = join(
        IOSConfig.Paths.getSourceRoot(config.modRequest.projectRoot),
        "Images.xcassets",
        `${name}.colorset`,
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        join(folder, "Contents.json"),
        JSON.stringify({
          colors: [
            { idiom: "universal", color: color(accent.light) },
            {
              idiom: "universal",
              appearances: [{ appearance: "luminosity", value: "dark" }],
              color: color(accent.dark),
            },
          ],
          info: { author: "xcode", version: 1 },
        }),
      );
      return config;
    },
  ]);
  return withXcodeProject(config, (config) => {
    config.modResults.updateBuildProperty(
      "ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME",
      name,
      undefined,
      config.modRequest.projectName,
    );
    return config;
  });
};

/**
 * Android's manifest cannot limit plain HTTP to local addresses, so it allows
 * it for all hosts. The connect screen refuses plain HTTP to public hosts
 * (addressProblem in src/data/server-address.ts).
 */
const withCleartextTraffic: ConfigPlugin = (config) =>
  withAndroidManifest(config, (config) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults).$[
      "android:usesCleartextTraffic"
    ] = "true";
    return config;
  });

/**
 * Downloaded books and cached cover thumbnails can be fetched again, so
 * Android's backups and device transfers leave out their folders. iOS does
 * the same through excludeFromBackup in src/features/downloads/backup.ts.
 */
const withDownloadsOutOfBackup: ConfigPlugin = (config) => {
  const backupRules = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
  <exclude domain="file" path="downloads/"/>
  <exclude domain="file" path="ebooks/"/>
  <exclude domain="file" path="thumbnails/"/>
</full-backup-content>
`;
  const dataExtractionRules = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
    <exclude domain="file" path="downloads/"/>
    <exclude domain="file" path="ebooks/"/>
    <exclude domain="file" path="thumbnails/"/>
  </cloud-backup>
  <device-transfer>
    <exclude domain="file" path="downloads/"/>
    <exclude domain="file" path="ebooks/"/>
    <exclude domain="file" path="thumbnails/"/>
  </device-transfer>
</data-extraction-rules>
`;
  config = withDangerousMod(config, [
    "android",
    (config) => {
      const folder = join(
        config.modRequest.platformProjectRoot,
        "app/src/main/res/xml",
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "backup_rules.xml"), backupRules);
      writeFileSync(
        join(folder, "data_extraction_rules.xml"),
        dataExtractionRules,
      );
      return config;
    },
  ]);
  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      config.modResults,
    );
    application.$["android:fullBackupContent"] = "@xml/backup_rules";
    application.$["android:dataExtractionRules"] = "@xml/data_extraction_rules";
    return config;
  });
};

/**
 * Makes the app's Android theme follow the device's appearance, as
 * `userInterfaceStyle` says (Android ignores it without expo-system-ui), and
 * gives its dialogs and pickers the accent colour of each appearance.
 */
const withAccentTheme: ConfigPlugin<{ light: string; dark: string }> = (
  config,
  accent,
) => {
  const name = "hootshelfAccent";
  config = withAndroidColors(config, (config) => {
    config.modResults = AndroidConfig.Colors.assignColorValue(
      config.modResults,
      { name, value: accent.light },
    );
    return config;
  });
  config = withAndroidColorsNight(config, (config) => {
    config.modResults = AndroidConfig.Colors.assignColorValue(
      config.modResults,
      { name, value: accent.dark },
    );
    return config;
  });
  return withAndroidStyles(config, (config) => {
    const theme = config.modResults.resources.style?.find(
      (style) => style.$.name === "AppTheme",
    );
    if (!theme) throw new Error("The Android project has no AppTheme.");
    theme.$.parent = "Theme.AppCompat.DayNight.NoActionBar";
    theme.item = [
      ...(theme.item ?? []).filter((item) => item.$.name !== "colorAccent"),
      { $: { name: "colorAccent" }, _: `@color/${name}` },
    ];
    return config;
  });
};

/**
 * Phones stay upright, tablets rotate. A manifest lock does not do this:
 * Android 16 ignores it on screens of 600dp and wider, older versions do not.
 * So the manifest sets none and MainActivity locks portrait itself where the
 * smallest width is under 600dp. It checks again when the configuration
 * changes, as a foldable moves between its small and large screen.
 */
const withPhonePortraitLock: ConfigPlugin = (config) => {
  config = withAndroidManifest(config, (config) => {
    delete AndroidConfig.Manifest.getMainActivityOrThrow(config.modResults).$[
      "android:screenOrientation"
    ];
    return config;
  });
  return withMainActivity(config, (config) => {
    const { language, contents } = config.modResults;
    if (language !== "kt") {
      throw new Error(`MainActivity is ${language}, not Kotlin.`);
    }
    const onCreateCall = /^( *)super\.onCreate\([^)]*\)\n/m;
    if (!onCreateCall.test(contents)) {
      throw new Error("MainActivity has no super.onCreate call to patch.");
    }
    const classEnd = contents.lastIndexOf("}");
    if (classEnd === -1) throw new Error("MainActivity has no closing brace.");
    const lockMethods = `
  private fun lockPortraitOnPhones() {
    requestedOrientation =
      if (resources.configuration.smallestScreenWidthDp < 600) {
        android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
      } else {
        android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
      }
  }

  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    lockPortraitOnPhones()
  }
`;
    const patched = `${contents.slice(0, classEnd)}${lockMethods}${contents.slice(classEnd)}`;
    config.modResults.contents = patched.replace(
      onCreateCall,
      (call, indent) => `${call}${indent}lockPortraitOnPhones()\n`,
    );
    return config;
  });
};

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

/**
 * Builds the e-book reader on Android: Readium's Kotlin libraries need Kotlin
 * 2.3.20 and core library desugaring (the wrapper's and Readium's install
 * notes), and R8 must keep what is reached by name.
 */
const withReadiumAndroid: ConfigPlugin = (config) => {
  config = withGradleProperties(config, (config) => {
    const settings = {
      "android.kotlinVersion": "2.3.20",
      // R8 over Readium's libraries runs out of the default 512 MB of Metaspace.
      "org.gradle.jvmargs": "-Xmx4096m -XX:MaxMetaspaceSize=1024m",
    };
    config.modResults = config.modResults.filter(
      (item) => item.type !== "property" || !(item.key in settings),
    );
    for (const [key, value] of Object.entries(settings)) {
      config.modResults.push({ type: "property", key, value });
    }
    return config;
  });
  config = withAppBuildGradle(config, (config) => {
    let gradle = config.modResults.contents;
    if (gradle.includes("coreLibraryDesugaring")) return config;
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
    config.modResults.contents = gradle;
    return config;
  });
  config = withSettingsGradle(config, (config) => {
    if (!config.modResults.contents.includes(readiumProjectDirFix)) {
      config.modResults.contents += readiumProjectDirFix;
    }
    return config;
  });
  return withDangerousMod(config, [
    "android",
    (config) => {
      const file = join(
        config.modRequest.platformProjectRoot,
        "app/proguard-rules.pro",
      );
      const rules = readFileSync(file, "utf8");
      if (!rules.includes("org.readium")) {
        writeFileSync(file, `${rules}${readiumKeepRules}`);
      }
      return config;
    },
  ]);
};

/**
 * Links the e-book reader's iOS pods: Readium's podspecs live in their own
 * source, and the wrapper brings scripts that declare the pods and fix their
 * build settings.
 */
const withReadiumPods: ConfigPlugin = (config) =>
  withPodfile(config, (config) => {
    let podfile = config.modResults.contents;
    if (podfile.includes("readium_pods")) return config;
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
    config.modResults.contents = `source 'https://github.com/readium/podspecs'\nsource 'https://cdn.cocoapods.org/'\n${podfile}`;
    return config;
  });

/**
 * Adds the CarPlay audio scene and entitlement: iOS creates a
 * `CPTemplateApplicationScene` handled by `HootshelfCarPlaySceneDelegate` in
 * `modules/car-audio` alongside the phone's `SceneDelegate`.
 */
const withCarPlay: ConfigPlugin = (config) => {
  config = withEntitlementsPlist(config, (config) => {
    config.modResults["com.apple.developer.carplay-audio"] = true;
    return config;
  });
  return withInfoPlist(config, (config) => {
    const existing =
      (config.modResults.UIApplicationSceneManifest as
        | Record<string, unknown>
        | undefined) ?? {};
    const configs =
      (existing.UISceneConfigurations as Record<string, unknown> | undefined) ??
      {};
    (config.modResults as Record<string, unknown>).UIApplicationSceneManifest =
      {
        ...existing,
        UIApplicationSupportsMultipleScenes: true,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication:
            configs.UIWindowSceneSessionRoleApplication ?? [
              {
                UISceneConfigurationName: "Default Configuration",
                UISceneDelegateClassName:
                  "$(PRODUCT_MODULE_NAME).SceneDelegate",
              },
            ],
          ...configs,
          CPTemplateApplicationSceneSessionRoleApplication: [
            {
              UISceneClassName: "CPTemplateApplicationScene",
              UISceneConfigurationName: "CarPlay Configuration",
              UISceneDelegateClassName: "HootshelfCarPlaySceneDelegate",
            },
          ],
        },
      };
    return config;
  });
};

/**
 * Declares Android Auto media support: writes `automotive_app_desc.xml` and
 * links it from the manifest so Android Auto discovers `CarAudioService`
 * (`modules/car-audio`).
 */
const withAndroidAuto: ConfigPlugin = (config) => {
  const automotiveDesc = `<?xml version="1.0" encoding="utf-8"?>
<automotiveApp>
  <uses name="media" />
</automotiveApp>
`;
  config = withDangerousMod(config, [
    "android",
    (config) => {
      const folder = join(
        config.modRequest.platformProjectRoot,
        "app/src/main/res/xml",
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "automotive_app_desc.xml"), automotiveDesc);
      return config;
    },
  ]);
  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      config.modResults,
    );
    const metaKey = "com.google.android.gms.car.application";
    application["meta-data"] = [
      ...(application["meta-data"] ?? []).filter(
        (entry) => entry.$["android:name"] !== metaKey,
      ),
      {
        $: {
          "android:name": metaKey,
          "android:resource": "@xml/automotive_app_desc",
        },
      },
    ];
    return config;
  });
};

// Plain HTTP only to unqualified names, .local names, IP addresses and names
// under these home network domains, as in src/data/server-address.ts.
const homeDomain = {
  NSIncludesSubdomains: true,
  NSExceptionAllowsInsecureHTTPLoads: true,
};

const config: ExpoConfig = {
  name: "Hootshelf",
  slug: "hootshelf",
  scheme: "hootshelf",
  // From the release's tag in CI (scripts/app-version.mjs).
  version: process.env.HOOTSHELF_VERSION ?? "0.0.0",
  orientation: "portrait",
  // The app follows the device's appearance.
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  // The system's permission questions, in the phone's language: the keys are
  // Info.plist's usage descriptions, which the config and the plugins below
  // set in English (the fallback for any other language).
  locales: { en: "./locales/en.json", de: "./locales/de.json" },
  ios: {
    icon: "./assets/AppIcon.icon",
    supportsTablet: true,
    bundleIdentifier: "dev.stegmeyer.hootshelf",
    // App Store Connect takes an upload only with a higher build number than
    // the ones before; the TestFlight workflow passes its run number.
    buildNumber: process.env.IOS_BUILD_NUMBER ?? "1",
    // The team belongs to whoever builds, not to the repository: set it in
    // .env.local, which git ignores.
    appleTeamId: process.env.APPLE_TEAM_ID,
    // The app encrypts only through the system's HTTPS, which is exempt from
    // export rules, so App Store Connect does not ask about it for each build.
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      NSAppTransportSecurity: {
        NSAllowsLocalNetworking: true,
        NSExceptionDomains: {
          "home.arpa": homeDomain,
          "fritz.box": homeDomain,
          lan: homeDomain,
          internal: homeDomain,
          home: homeDomain,
        },
      },
      NSCameraUsageDescription:
        "Hootshelf uses the camera to scan the barcodes on your books and to photograph their covers.",
      NSLocalNetworkUsageDescription:
        "Hootshelf connects to your library's server when it runs in your home network.",
    },
  },
  android: {
    package: "dev.stegmeyer.hootshelf",
    // Android installs a build only over one with a lower or equal number;
    // the GitHub workflow passes one made from the version.
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    // The icon on 66% of the canvas, so that the launcher's mask, which shows
    // about that much of it, cuts nothing off.
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: lightColors.accent,
    },
    // The camera and the photo picker need no storage permission, and
    // nothing records sound.
    blockedPermissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ],
  },
  plugins: [
    "expo-router",
    "expo-iap",
    [
      "expo-font",
      {
        ios: {
          fonts: [
            "./node_modules/@expo-google-fonts/literata/600SemiBold/Literata_600SemiBold.ttf",
            "./node_modules/@expo-google-fonts/literata/400Regular/Literata_400Regular.ttf",
            "./node_modules/@expo-google-fonts/literata/400Regular_Italic/Literata_400Regular_Italic.ttf",
            "./node_modules/@expo-google-fonts/literata/700Bold/Literata_700Bold.ttf",
          ],
        },
        // Android names a font by the family set here, as iOS by its
        // PostScript name, which src/theme.ts uses on both. Plain paths are
        // assets, where the reader's pages find Literata and React Native
        // finds a font by its file name.
        android: {
          fonts: [
            {
              fontFamily: "Literata-SemiBold",
              fontDefinitions: [
                {
                  path: "./node_modules/@expo-google-fonts/literata/600SemiBold/Literata_600SemiBold.ttf",
                  weight: 600,
                },
              ],
            },
            "./node_modules/@expo-google-fonts/literata/400Regular/Literata_400Regular.ttf",
            "./node_modules/@expo-google-fonts/literata/400Regular_Italic/Literata_400Regular_Italic.ttf",
            "./node_modules/@expo-google-fonts/literata/700Bold/Literata_700Bold.ttf",
          ],
        },
      },
    ],
    // The languages of packages/locales, so that the system shows its own
    // texts in the app, such as menus and network errors, in the same language.
    [
      "expo-localization",
      { supportedLocales: { ios: ["en", "de"], android: ["en", "de"] } },
    ],
    // Scanning records no sound, so the app does not ask for the microphone.
    ["expo-camera", { microphonePermission: false, recordAudioAndroid: false }],
    // Audiobooks play in the background with lock-screen controls (iOS
    // UIBackgroundModes "audio", Android's media playback service); nothing
    // records sound.
    [
      "expo-audio",
      {
        microphonePermission: false,
        recordAudioAndroid: false,
        enableBackgroundPlayback: true,
        enableBackgroundRecording: false,
      },
    ],
    // Only still pictures are taken or chosen, as covers.
    [
      "expo-image-picker",
      {
        photosPermission:
          "Hootshelf uses your photos when you choose a picture as a book's cover.",
        microphonePermission: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

const accent = { light: lightColors.accent, dark: darkColors.accent };

export default withAndroidAuto(
  withCarPlay(
    withReadiumPods(
      withReadiumAndroid(
        withPhonePortraitLock(
          withAccentTheme(
            withCleartextTraffic(
              withDownloadsOutOfBackup(withAccentColor(config, accent)),
            ),
            accent,
          ),
        ),
      ),
    ),
  ),
);
