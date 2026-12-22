import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withDangerousMod,
} from "expo/config-plugins";

const automotiveDesc = `<?xml version="1.0" encoding="utf-8"?>
<automotiveApp>
  <uses name="media" />
</automotiveApp>
`;

export function declareAndroidAuto(
  manifest: AndroidConfig.Manifest.AndroidManifest,
) {
  const application =
    AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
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
}

/**
 * Declares Android Auto media support: writes `automotive_app_desc.xml` and
 * links it from the manifest so Android Auto discovers `CarAudioService`
 * (`modules/car-audio`).
 */
export const withAndroidAuto: ConfigPlugin = (config) => {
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
    declareAndroidAuto(config.modResults);
    return config;
  });
};
