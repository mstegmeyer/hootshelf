import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type ConfigPlugin,
  withDangerousMod,
  withXcodeProject,
  type XcodeProject,
} from "expo/config-plugins";

const shareExtensionName = "HootshelfShare";

const shareExtensionInfoPlist = `<?xml version="1.0" encoding="UTF-8"?>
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
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionAttributes</key>
    <dict>
      <key>NSExtensionActivationRule</key>
      <dict>
        <key>NSExtensionActivationSupportsText</key>
        <true/>
        <key>NSExtensionActivationSupportsWebURLWithMaxCount</key>
        <integer>1</integer>
        <key>NSExtensionActivationSupportsWebPageWithMaxCount</key>
        <integer>1</integer>
      </dict>
      <key>NSExtensionJavaScriptPreprocessingFile</key>
      <string>SharePreprocessor</string>
    </dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.share-services</string>
    <key>NSExtensionPrincipalClass</key>
    <string>$(PRODUCT_MODULE_NAME).ShareViewController</string>
  </dict>
</dict>
</plist>
`;

const sources = ["ShareViewController.swift", "SharePreprocessor.js"];

type Extension = {
  bundleId: string;
  version: string;
  buildNumber: string;
  teamId: string | undefined;
};

/** Adds the extension's target to the Xcode project, once. */
export function addShareExtension(
  project: XcodeProject,
  { bundleId, version, buildNumber, teamId }: Extension,
) {
  if (project.pbxTargetByName(shareExtensionName)) return;

  // Without an app target first, the extension would be built into nothing.
  const [first] = project.getFirstProject().firstProject.targets;
  const productType =
    first && project.pbxNativeTargetSection()[first.value]?.productType;
  if (productType !== '"com.apple.product-type.application"') {
    throw new Error(
      "withShareExtensionIOS: the Xcode project's first target is not an app.",
    );
  }

  const pbxGroup = project.addPbxGroup(
    [...sources, "Info.plist"],
    shareExtensionName,
    shareExtensionName,
  );
  const mainGroupId = project.getFirstProject().firstProject.mainGroup;
  project.addToPbxGroup(pbxGroup.uuid, mainGroupId);

  const target = project.addTarget(
    shareExtensionName,
    "app_extension",
    shareExtensionName,
    bundleId,
  );
  const objects = project.hash.project.objects;
  objects.PBXTargetDependency ??= {};
  objects.PBXContainerItemProxy ??= {};
  project.addTargetDependency(first.value, [target.uuid]);
  project.addBuildPhase(
    ["ShareViewController.swift"],
    "PBXSourcesBuildPhase",
    "Sources",
    target.uuid,
  );
  project.addBuildPhase(
    ["SharePreprocessor.js"],
    "PBXResourcesBuildPhase",
    "Resources",
    target.uuid,
  );

  const configurations = project.pbxXCBuildConfigurationSection();
  const configList =
    project.pbxXCConfigurationList()[
      target.pbxNativeTarget.buildConfigurationList
    ];
  if (!configList?.buildConfigurations?.length) {
    throw new Error(
      `withShareExtensionIOS: ${shareExtensionName} has no build configurations.`,
    );
  }
  for (const { value } of configList.buildConfigurations as {
    value: string;
  }[]) {
    const entry = configurations[value];
    if (!entry?.buildSettings) {
      throw new Error(
        `withShareExtensionIOS: build configuration ${value} has no settings.`,
      );
    }
    Object.assign(entry.buildSettings, {
      INFOPLIST_FILE: `"${shareExtensionName}/Info.plist"`,
      PRODUCT_BUNDLE_IDENTIFIER: `"${bundleId}"`,
      MARKETING_VERSION: `"${version}"`,
      CURRENT_PROJECT_VERSION: `"${buildNumber}"`,
      SWIFT_VERSION: "5.0",
      TARGETED_DEVICE_FAMILY: '"1,2"',
      IPHONEOS_DEPLOYMENT_TARGET: "15.1",
      GENERATE_INFOPLIST_FILE: "NO",
      SKIP_INSTALL: "YES",
      APPLICATION_EXTENSION_API_ONLY: "YES",
      CODE_SIGN_STYLE: "Automatic",
      ...(teamId ? { DEVELOPMENT_TEAM: teamId } : {}),
    });
  }
}

/**
 * Adds a lightweight iOS Share Extension (`HootshelfShare`) that forwards
 * shared URLs and text to the main app through `hootshelf://share`.
 */
export const withShareExtensionIOS: ConfigPlugin = (config) => {
  config = withDangerousMod(config, [
    "ios",
    (config) => {
      const folder = join(
        config.modRequest.platformProjectRoot,
        shareExtensionName,
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "Info.plist"), shareExtensionInfoPlist);
      for (const file of sources) {
        copyFileSync(
          join(config.modRequest.projectRoot, "plugins/share-extension", file),
          join(folder, file),
        );
      }
      return config;
    },
  ]);

  return withXcodeProject(config, (config) => {
    addShareExtension(config.modResults, {
      bundleId: `${config.ios?.bundleIdentifier ?? "dev.stegmeyer.hootshelf"}.share`,
      version: config.version ?? "0.0.0",
      buildNumber: config.ios?.buildNumber ?? "1",
      teamId: config.ios?.appleTeamId,
    });
    return config;
  });
};
