import { describe, expect, test } from "vitest";
import {
  lockPortraitOnPhones,
  unlockOrientation,
} from "./phone-portrait-lock.ts";
import { mainActivity, manifest } from "./sample-android.ts";

describe("the portrait lock", () => {
  test("moves from the manifest into MainActivity", () => {
    const sample = manifest(true);
    unlockOrientation(sample);
    expect(
      sample.manifest.application?.[0]?.activity?.[0]?.$,
    ).not.toHaveProperty(["android:screenOrientation"]);
    const patched = lockPortraitOnPhones(mainActivity, "kt");
    expect(patched).toContain(
      "super.onCreate(null)\n    lockPortraitOnPhones()\n",
    );
    expect(patched).toContain("private fun lockPortraitOnPhones()");
  });

  test("stops the build without the activity or its onCreate", () => {
    expect(() => unlockOrientation(manifest(true, false))).toThrow(
      "MainActivity",
    );
    expect(() => lockPortraitOnPhones("class MainActivity {}", "kt")).toThrow(
      "no super.onCreate",
    );
    expect(() => lockPortraitOnPhones(mainActivity, "java")).toThrow(
      "not Kotlin",
    );
  });
});
