import type { ExpoConfig } from "expo/config";
import { widgetTexts, withHomeWidget } from "./modules/home-widget/plugin.ts";
import { withAccentColor } from "./plugins/accent-color.ts";
import { withAccentTheme } from "./plugins/accent-theme.ts";
import { withAndroidAuto } from "./plugins/android-auto.ts";
import { withCarPlay } from "./plugins/car-play.ts";
import { withCleartextTraffic } from "./plugins/cleartext-traffic.ts";
import { withDownloadsOutOfBackup } from "./plugins/downloads-out-of-backup.ts";
import { withOptionalFeatures } from "./plugins/optional-features.ts";
import { withPhonePortraitLock } from "./plugins/phone-portrait-lock.ts";
import { withReadiumAndroid } from "./plugins/readium-android.ts";
import { withReadiumPods } from "./plugins/readium-pods.ts";
import { withShareExtensionIOS } from "./plugins/share-extension-ios.ts";
import { withShareTargetAndroid } from "./plugins/share-target-android.ts";
import { darkColors, lightColors } from "./src/theme.ts";

// Plain HTTP only to unqualified names, .local names, IP addresses and names
// under these home network domains, as in src/data/server-address.ts.
const homeDomain = {
  NSIncludesSubdomains: true,
  NSExceptionAllowsInsecureHTTPLoads: true,
};

/** The languages of packages/locales. */
const languages = Object.keys(widgetTexts);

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
  locales: Object.fromEntries(
    languages.map((language) => [language, `./locales/${language}.json`]),
  ),
  ios: {
    icon: "./assets/AppIcon.icon",
    supportsTablet: true,
    bundleIdentifier: "dev.stegmeyer.hootshelf",
    // App Store Connect takes an upload only with a higher build number than
    // the ones before; the TestFlight workflow passes the time.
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
      // The green of the picture, which a launcher may shift.
      backgroundColor: "#1f6b52",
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
    // Only local notifications, for loans due back: no push, so iOS builds
    // need no push entitlement. Android's status bar draws the owl in white.
    [
      "expo-notifications",
      {
        enableRemoteNotifications: false,
        icon: "./assets/notification-icon.png",
        color: lightColors.accent,
      },
    ],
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
    // So that the system shows its own texts in the app, such as menus and
    // network errors, in the same language.
    [
      "expo-localization",
      { supportedLocales: { ios: languages, android: languages } },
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

export default withHomeWidget(
  withShareExtensionIOS(
    withShareTargetAndroid(
      withAndroidAuto(
        withCarPlay(
          withReadiumPods(
            withReadiumAndroid(
              withPhonePortraitLock(
                withAccentTheme(
                  withCleartextTraffic(
                    withDownloadsOutOfBackup(
                      withOptionalFeatures(withAccentColor(config, accent)),
                    ),
                  ),
                  accent,
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  ),
);
