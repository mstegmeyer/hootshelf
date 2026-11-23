import type { ExpoConfig } from "expo/config";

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
        "Hootshelf uses the camera to scan the barcodes on your books.",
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
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
