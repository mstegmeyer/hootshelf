import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExpoConfig } from "expo/config";
import {
  type ConfigPlugin,
  IOSConfig,
  withDangerousMod,
  withXcodeProject,
} from "expo/config-plugins";
import { colors } from "./src/theme.ts";

/**
 * Makes a colour the app's tint, which iOS gives its prominent controls such
 * as a sheet's "Done" button, the way Xcode's templates do: as the asset
 * catalog's accent colour.
 */
const withAccentColor: ConfigPlugin<string> = (config, hex) => {
  const name = "AccentColor";
  const [red, green, blue] = [1, 3, 5].map(
    (at) => `0x${hex.slice(at, at + 2)}`,
  );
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
            {
              idiom: "universal",
              color: {
                "color-space": "srgb",
                components: { red, green, blue, alpha: "1.000" },
              },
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

// Plain HTTP only to unqualified names, .local names, IP addresses and names
// under these home network domains, as in apps/ios/Info.plist.
const homeDomain = {
  NSIncludesSubdomains: true,
  NSExceptionAllowsInsecureHTTPLoads: true,
};

const config: ExpoConfig = {
  name: "Hootshelf",
  slug: "hootshelf",
  scheme: "hootshelf",
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "light",
  icon: "./assets/icon.png",
  ios: {
    // Temporary, so the app installs next to the current one until cutover.
    bundleIdentifier: "dev.stegmeyer.hootshelf.mobile",
    // The team belongs to whoever builds, not to the repository.
    appleTeamId: process.env.APPLE_TEAM_ID,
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
  plugins: [
    "expo-router",
    [
      "expo-font",
      {
        ios: {
          fonts: [
            "./node_modules/@expo-google-fonts/literata/600SemiBold/Literata_600SemiBold.ttf",
          ],
        },
      },
    ],
    // The languages of packages/locales, so that iOS shows its own texts in
    // the app, such as menus and network errors, in the same language.
    ["expo-localization", { supportedLocales: { ios: ["en", "de"] } }],
    // Scanning records no sound, so the app does not ask for the microphone.
    ["expo-camera", { microphonePermission: false, recordAudioAndroid: false }],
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

export default withAccentColor(config, colors.accent);
