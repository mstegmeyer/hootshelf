import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
} from "expo/config-plugins";

export function allowCleartextTraffic(
  manifest: AndroidConfig.Manifest.AndroidManifest,
) {
  AndroidConfig.Manifest.getMainApplicationOrThrow(manifest).$[
    "android:usesCleartextTraffic"
  ] = "true";
}

/**
 * Android's manifest cannot limit plain HTTP to local addresses, so it allows
 * it for all hosts. The connect screen refuses plain HTTP to public hosts
 * (addressProblem in src/data/server-address.ts).
 */
export const withCleartextTraffic: ConfigPlugin = (config) =>
  withAndroidManifest(config, (config) => {
    allowCleartextTraffic(config.modResults);
    return config;
  });
