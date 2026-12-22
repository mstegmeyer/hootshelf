import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type ConfigPlugin,
  IOSConfig,
  withDangerousMod,
  withXcodeProject,
  type XcodeProject,
} from "expo/config-plugins";

const colorName = "AccentColor";

type Accent = { light: string; dark: string };

/** The asset catalog's `Contents.json` for the accent colour. */
export function accentColorSet(accent: Accent) {
  const color = (hex: string) => {
    const [red, green, blue] = [1, 3, 5].map(
      (at) => `0x${hex.slice(at, at + 2)}`,
    );
    return {
      "color-space": "srgb",
      components: { red, green, blue, alpha: "1.000" },
    };
  };
  return JSON.stringify({
    colors: [
      { idiom: "universal", color: color(accent.light) },
      {
        idiom: "universal",
        appearances: [{ appearance: "luminosity", value: "dark" }],
        color: color(accent.dark),
      },
    ],
    info: { author: "xcode", version: 1 },
  });
}

/** Names the colour as the app target's accent colour. */
export function setAccentColorName(
  project: XcodeProject,
  target: string | undefined,
) {
  if (!target || !project.pbxTargetByName(target)) {
    throw new Error(
      `withAccentColor: the Xcode project has no target ${target}.`,
    );
  }
  project.updateBuildProperty(
    "ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME",
    colorName,
    undefined,
    target,
  );
}

/**
 * Makes the accent the app's tint, which iOS gives its prominent controls such
 * as a sheet's "Done" button, the way Xcode's templates do: as the asset
 * catalog's accent colour, with its dark variant for the dark appearance.
 */
export const withAccentColor: ConfigPlugin<Accent> = (config, accent) => {
  config = withDangerousMod(config, [
    "ios",
    (config) => {
      const folder = join(
        IOSConfig.Paths.getSourceRoot(config.modRequest.projectRoot),
        "Images.xcassets",
        `${colorName}.colorset`,
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "Contents.json"), accentColorSet(accent));
      return config;
    },
  ]);
  return withXcodeProject(config, (config) => {
    setAccentColorName(config.modResults, config.modRequest.projectName);
    return config;
  });
};
