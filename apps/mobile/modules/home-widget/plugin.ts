import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type ConfigPlugin,
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} from "expo/config-plugins";
import de from "../../../../packages/locales/src/de/widget.ts";
import en from "../../../../packages/locales/src/en/widget.ts";
import { type Colors, darkColors, lightColors } from "../../src/theme.ts";

// The home-screen widget's texts and colours, which the system shows before
// the app has run: written into the iOS extension at prebuild, and kept as
// the Android module's resources (checked by plugin.test.ts).

const extensionName = "HootshelfWidget";

/** The texts the widget has of its own, by language. */
export const widgetTexts = { en, de } as const;

type Key = "name" | "wideName" | "description" | "signedOut";
const keys: Key[] = ["name", "wideName", "description", "signedOut"];

/** The theme colours the widget uses, under its own names. */
export const widgetColors = (colors: Colors) => ({
  ground: colors.ground,
  ink: colors.ink,
  inkMuted: colors.inkMuted,
  accent: colors.accent,
  track: colors.border,
  placeholder: colors.accentTint,
});

const snake = (name: string) =>
  name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

const escapeXml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"');

type Texts = Record<Key, string> & {
  preview: { title: string; reading: string; listening: string };
};

/** Android's `strings.xml` for one language, with the picker preview's sample texts. */
export function androidStrings(texts: Texts) {
  const entries: [string, string][] = [
    ...keys.map((key): [string, string] => [snake(key), texts[key]]),
    ...Object.entries(texts.preview).map(([key, value]): [string, string] => [
      `preview_${key}`,
      value,
    ]),
  ];
  const items = entries.map(
    ([name, value]) =>
      `  <string name="hootshelf_widget_${name}">${escapeXml(value)}</string>`,
  );
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${items.join("\n")}\n</resources>\n`;
}

const swiftString = (text: string) => JSON.stringify(text);

const rgb = (hex: string) =>
  [1, 3, 5]
    .map((at) => (Number.parseInt(hex.slice(at, at + 2), 16) / 255).toFixed(3))
    .join(", ");

/** `WidgetTheme.swift`: the texts in each language and the light and dark colours. */
export function widgetThemeSwift() {
  const languages = Object.entries(widgetTexts)
    .map(
      ([language, texts]) =>
        `    ${swiftString(language)}: [\n${keys
          .map(
            (key) => `      ${swiftString(key)}: ${swiftString(texts[key])},`,
          )
          .join("\n")}\n    ],`,
    )
    .join("\n");
  const light = widgetColors(lightColors);
  const dark = widgetColors(darkColors);
  const colors = (Object.keys(light) as (keyof typeof light)[])
    .map((name) => {
      const [lr, lg, lb] = rgb(light[name]).split(", ");
      const [dr, dg, db] = rgb(dark[name]).split(", ");
      return `  static let ${name} = Color(UIColor { traits in\n    traits.userInterfaceStyle == .dark\n      ? UIColor(red: ${dr}, green: ${dg}, blue: ${db}, alpha: 1)\n      : UIColor(red: ${lr}, green: ${lg}, blue: ${lb}, alpha: 1)\n  })`;
    })
    .join("\n");
  return `// Written by app.config.ts from packages/locales and src/theme.ts.
import SwiftUI
import UIKit

enum WidgetTexts {
  private static let all: [String: [String: String]] = [
${languages}
  ]

  private static func text(_ key: String) -> String {
    let language = Locale.preferredLanguages.first.map { String($0.prefix(2)) } ?? "en"
    return all[language]?[key] ?? all["en"]?[key] ?? key
  }

${keys.map((key) => `  static var ${key}: String { text(${swiftString(key)}) }`).join("\n")}
}

enum WidgetColors {
${colors}
}
`;
}

const extensionInfoPlist = (
  group: string,
) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>Hootshelf</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleLocalizations</key>
  <array>
${Object.keys(widgetTexts)
  .map((language) => `    <string>${language}</string>`)
  .join("\n")}
  </array>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>HootshelfAppGroup</key>
  <string>${group}</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`;

const entitlements = (group: string) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array>
    <string>${group}</string>
  </array>
</dict>
</plist>
`;

const appGroup = (bundleId: string) => `group.${bundleId}`;

/**
 * The WidgetKit extension `HootshelfWidget` (iOS 17 and later) and the app
 * group it shares with the app, where `modules/home-widget` writes the
 * snapshot.
 */
const withHomeWidgetIOS: ConfigPlugin = (config) => {
  const bundleId = config.ios?.bundleIdentifier ?? "dev.stegmeyer.hootshelf";
  const group = appGroup(bundleId);

  config = withEntitlementsPlist(config, (config) => {
    const key = "com.apple.security.application-groups";
    const groups = (config.modResults[key] as string[] | undefined) ?? [];
    if (!groups.includes(group)) groups.push(group);
    config.modResults[key] = groups;
    return config;
  });
  config = withInfoPlist(config, (config) => {
    config.modResults.HootshelfAppGroup = group;
    return config;
  });
  config = withDangerousMod(config, [
    "ios",
    (config) => {
      const folder = join(config.modRequest.platformProjectRoot, extensionName);
      mkdirSync(folder, { recursive: true });
      copyFileSync(
        join(
          config.modRequest.projectRoot,
          "modules/home-widget/widget/ReadingWidget.swift",
        ),
        join(folder, "ReadingWidget.swift"),
      );
      writeFileSync(join(folder, "WidgetTheme.swift"), widgetThemeSwift());
      writeFileSync(join(folder, "Info.plist"), extensionInfoPlist(group));
      writeFileSync(
        join(folder, `${extensionName}.entitlements`),
        entitlements(group),
      );
      return config;
    },
  ]);

  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    if (project.pbxTargetByName(extensionName)) return config;

    const extensionId = `${bundleId}.widget`;
    const version = config.version ?? "0.0.0";
    const buildNumber = config.ios?.buildNumber ?? "1";
    const teamId = config.ios?.appleTeamId;
    const sources = ["ReadingWidget.swift", "WidgetTheme.swift"];

    const pbxGroup = project.addPbxGroup(
      [...sources, `${extensionName}.entitlements`],
      extensionName,
      extensionName,
    );
    const mainGroupId = project.getFirstProject().firstProject.mainGroup;
    project.addToPbxGroup(pbxGroup.uuid, mainGroupId);

    const target = project.addTarget(
      extensionName,
      "app_extension",
      extensionName,
      extensionId,
    );
    const mainTarget = project.getFirstTarget();
    if (mainTarget?.uuid) {
      const objects = project.hash.project.objects;
      objects.PBXTargetDependency ??= {};
      objects.PBXContainerItemProxy ??= {};
      project.addTargetDependency(mainTarget.uuid, [target.uuid]);
    }
    project.addBuildPhase(
      sources,
      "PBXSourcesBuildPhase",
      "Sources",
      target.uuid,
    );
    project.addBuildPhase(
      [],
      "PBXResourcesBuildPhase",
      "Resources",
      target.uuid,
    );
    project.addBuildPhase(
      [],
      "PBXFrameworksBuildPhase",
      "Frameworks",
      target.uuid,
    );

    const configurations = project.pbxXCBuildConfigurationSection();
    const configList =
      project.pbxXCConfigurationList()[
        target.pbxNativeTarget.buildConfigurationList
      ];
    for (const { value } of (configList?.buildConfigurations ?? []) as {
      value: string;
    }[]) {
      const entry = configurations[value];
      if (!entry?.buildSettings) continue;
      Object.assign(entry.buildSettings, {
        INFOPLIST_FILE: `"${extensionName}/Info.plist"`,
        CODE_SIGN_ENTITLEMENTS: `"${extensionName}/${extensionName}.entitlements"`,
        PRODUCT_BUNDLE_IDENTIFIER: `"${extensionId}"`,
        MARKETING_VERSION: `"${version}"`,
        CURRENT_PROJECT_VERSION: `"${buildNumber}"`,
        SWIFT_VERSION: "5.0",
        TARGETED_DEVICE_FAMILY: '"1,2"',
        IPHONEOS_DEPLOYMENT_TARGET: "17.0",
        LD_RUNPATH_SEARCH_PATHS: `"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"`,
        GENERATE_INFOPLIST_FILE: "NO",
        SKIP_INSTALL: "YES",
        APPLICATION_EXTENSION_API_ONLY: "YES",
        CODE_SIGN_STYLE: "Automatic",
        ...(teamId ? { DEVELOPMENT_TEAM: teamId } : {}),
      });
    }
    return config;
  });
};

/** Android's colours for one appearance. */
export function androidColors(colors: Colors) {
  const items = Object.entries(widgetColors(colors)).map(
    ([name, value]) =>
      `  <color name="hootshelf_widget_${snake(name)}">${value}</color>`,
  );
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${items.join("\n")}\n</resources>\n`;
}

/**
 * The resources the module keeps in `android/src/main/res`: its texts in
 * every language and the theme's colours. A library's resources are linked
 * on their own, so what its layouts and manifest name must be its own;
 * `plugin.test.ts` checks that they match packages/locales and src/theme.ts.
 */
export const moduleResources = () => ({
  ...Object.fromEntries(
    Object.entries(widgetTexts).map(([language, texts]) => [
      `${language === "en" ? "values" : `values-${language}`}/hootshelf_widget_strings.xml`,
      androidStrings(texts),
    ]),
  ),
  "values/hootshelf_widget_colors.xml": androidColors(lightColors),
  "values-night/hootshelf_widget_colors.xml": androidColors(darkColors),
});

export const withHomeWidget: ConfigPlugin = withHomeWidgetIOS;
