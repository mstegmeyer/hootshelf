import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withMainActivity,
} from "expo/config-plugins";

export function unlockOrientation(
  manifest: AndroidConfig.Manifest.AndroidManifest,
) {
  delete AndroidConfig.Manifest.getMainActivityOrThrow(manifest).$[
    "android:screenOrientation"
  ];
}

export function lockPortraitOnPhones(contents: string, language: string) {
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
  return patched.replace(
    onCreateCall,
    (call, indent) => `${call}${indent}lockPortraitOnPhones()\n`,
  );
}

/**
 * Phones stay upright, tablets rotate. A manifest lock does not do this:
 * Android 16 ignores it on screens of 600dp and wider, older versions do not.
 * So the manifest sets none and MainActivity locks portrait itself where the
 * smallest width is under 600dp. It checks again when the configuration
 * changes, as a foldable moves between its small and large screen.
 */
export const withPhonePortraitLock: ConfigPlugin = (config) => {
  config = withAndroidManifest(config, (config) => {
    unlockOrientation(config.modResults);
    return config;
  });
  return withMainActivity(config, (config) => {
    const { language, contents } = config.modResults;
    config.modResults.contents = lockPortraitOnPhones(contents, language);
    return config;
  });
};
