import {
  type AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
} from "expo/config-plugins";

const optionalFeatures = [
  "android.hardware.camera",
  "android.hardware.wifi",
  "android.hardware.screen.portrait",
];

export function makeFeaturesOptional({
  manifest,
}: AndroidConfig.Manifest.AndroidManifest) {
  const others = (manifest["uses-feature"] ?? []).filter(
    ({ $ }) => !optionalFeatures.includes($["android:name"]),
  );
  manifest["uses-feature"] = [
    ...others,
    ...optionalFeatures.map((name) => ({
      $: { "android:name": name, "android:required": "false" as const },
    })),
  ];
}

/**
 * Google Play hides an app from devices without a feature it requires, and
 * takes a permission (camera, Wi-Fi state) or an activity locked to portrait
 * (ML Kit has two) for such a requirement unless the manifest says otherwise.
 * Without a camera, only scanning and photographing covers are missing.
 */
export const withOptionalFeatures: ConfigPlugin = (config) =>
  withAndroidManifest(config, (config) => {
    makeFeaturesOptional(config.modResults);
    return config;
  });
