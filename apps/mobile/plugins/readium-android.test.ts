import { describe, expect, test } from "vitest";
import {
  addDesugaring,
  addKeepRules,
  addProjectDirFix,
  setReadiumProperties,
} from "./readium-android.ts";

const gradle = "android {\n}\ndependencies {\n}\n";

describe("Readium's Android build", () => {
  test("gets desugaring, its properties, folder and keep rules once", () => {
    const patched = addDesugaring(gradle);
    expect(patched).toContain("coreLibraryDesugaringEnabled = true");
    expect(patched).toContain("desugar_jdk_libs");
    expect(addDesugaring(patched)).toBe(patched);
    expect(
      setReadiumProperties([
        { type: "property", key: "android.kotlinVersion", value: "1" },
      ]).map((item) => item.type === "property" && item.key),
    ).toEqual(["android.kotlinVersion", "org.gradle.jvmargs"]);
    const settings = addProjectDirFix("rootProject.name = 'x'\n");
    expect(addProjectDirFix(settings)).toBe(settings);
    const rules = addKeepRules("");
    expect(rules).toContain("-keep class org.readium.**");
    expect(addKeepRules(rules)).toBe(rules);
  });

  test("stops the build without the blocks of app/build.gradle", () => {
    expect(() => addDesugaring("dependencies {\n}\n")).toThrow(
      "the android block not found",
    );
    expect(() => addDesugaring("android {\n}\n")).toThrow(
      "the dependencies block not found",
    );
  });
});
