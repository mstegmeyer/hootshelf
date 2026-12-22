import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { XcodeProject } from "expo/config-plugins";

// The library prebuild edits the project with, reached through Expo so that the
// app needs no dependency of its own on it.
const expo = createRequire(
  createRequire(import.meta.url).resolve("expo/config-plugins"),
);
const xcode = createRequire(expo.resolve("@expo/config-plugins"))("xcode");

/** A parsed Xcode project with one app target, "Sample", or with none. */
export function sampleXcodeProject({ withApp = true } = {}): XcodeProject {
  const folder = mkdtempSync(join(tmpdir(), "pbxproj-"));
  const file = join(folder, "project.pbxproj");
  writeFileSync(
    file,
    `// !$*UTF8*$!
{
  archiveVersion = 1;
  objectVersion = 54;
  objects = {
/* Begin PBXBuildFile section */
/* End PBXBuildFile section */
/* Begin PBXFileReference section */
/* End PBXFileReference section */
/* Begin PBXGroup section */
    G1 = { isa = PBXGroup; children = ( ); sourceTree = "<group>"; };
/* End PBXGroup section */
/* Begin PBXNativeTarget section */
${
  withApp
    ? `    T1 /* Sample */ = { isa = PBXNativeTarget; name = Sample; buildConfigurationList = L1; buildPhases = ( ); dependencies = ( ); productType = "com.apple.product-type.application"; };`
    : ""
}
/* End PBXNativeTarget section */
/* Begin PBXProject section */
    P1 /* Project object */ = { isa = PBXProject; mainGroup = G1; targets = ( ${withApp ? "T1 /* Sample */, " : ""}); };
/* End PBXProject section */
/* Begin XCBuildConfiguration section */
    C1 /* Release */ = { isa = XCBuildConfiguration; name = Release; buildSettings = { PRODUCT_NAME = Sample; }; };
/* End XCBuildConfiguration section */
/* Begin XCConfigurationList section */
    L1 = { isa = XCConfigurationList; buildConfigurations = ( C1 /* Release */, ); };
/* End XCConfigurationList section */
  };
  rootObject = P1 /* Project object */;
}
`,
  );
  const project = xcode.project(file);
  project.parseSync();
  rmSync(folder, { recursive: true });
  return project;
}

/** The build settings of every configuration that sets `key`. */
export const settingsWith = (project: XcodeProject, key: string) =>
  Object.values(project.pbxXCBuildConfigurationSection())
    .map(
      (entry) =>
        (entry as { buildSettings?: Record<string, string> }).buildSettings,
    )
    .filter((settings) => settings?.[key] !== undefined);
