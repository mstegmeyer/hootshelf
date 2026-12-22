import type { XcodeProject } from "expo/config-plugins";

// The app's extensions stop the build where Xcode would otherwise build the
// app without them, or them without their settings.

/** The app's target. Without one first, the extension would be built into nothing. */
export function appTarget(project: XcodeProject, extension: string): string {
  const [first] = project.getFirstProject().firstProject.targets;
  const productType =
    first && project.pbxNativeTargetSection()[first.value]?.productType;
  if (productType !== '"com.apple.product-type.application"') {
    throw new Error(
      `${extension}: the Xcode project's first target is not an app.`,
    );
  }
  return first.value;
}

/** Sets the build settings of an extension's target in all its configurations. */
export function setBuildSettings(
  project: XcodeProject,
  extension: string,
  target: { pbxNativeTarget: { buildConfigurationList: string } },
  settings: Record<string, string>,
) {
  const configurations = project.pbxXCBuildConfigurationSection();
  const configList =
    project.pbxXCConfigurationList()[
      target.pbxNativeTarget.buildConfigurationList
    ];
  if (!configList?.buildConfigurations?.length) {
    throw new Error(`${extension} has no build configurations.`);
  }
  for (const { value } of configList.buildConfigurations as {
    value: string;
  }[]) {
    const entry = configurations[value];
    if (!entry?.buildSettings) {
      throw new Error(
        `${extension}: build configuration ${value} has no settings.`,
      );
    }
    Object.assign(entry.buildSettings, settings);
  }
}
