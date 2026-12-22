import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
} from "expo/config-plugins";

const name = "hootshelfAccent";

export function followAppearance(styles: AndroidConfig.Resources.ResourceXML) {
  const theme = styles.resources.style?.find(
    (style) => style.$.name === "AppTheme",
  );
  if (!theme) throw new Error("The Android project has no AppTheme.");
  theme.$.parent = "Theme.AppCompat.DayNight.NoActionBar";
  theme.item = [
    ...(theme.item ?? []).filter((item) => item.$.name !== "colorAccent"),
    { $: { name: "colorAccent" }, _: `@color/${name}` },
  ];
}

/**
 * Makes the app's Android theme follow the device's appearance, as
 * `userInterfaceStyle` says (Android ignores it without expo-system-ui), and
 * gives its dialogs and pickers the accent colour of each appearance.
 */
export const withAccentTheme: ConfigPlugin<{ light: string; dark: string }> = (
  config,
  accent,
) => {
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
    followAppearance(config.modResults);
    return config;
  });
};
