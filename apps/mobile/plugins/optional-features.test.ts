import { describe, expect, test } from "vitest";
import { makeFeaturesOptional } from "./optional-features.ts";
import { manifest } from "./sample-android.ts";

const feature = (name: string, required: "true" | "false") => ({
  $: { "android:name": name, "android:required": required },
});

const optional = [
  feature("android.hardware.camera", "false"),
  feature("android.hardware.wifi", "false"),
  feature("android.hardware.screen.portrait", "false"),
];

describe("optional device features", () => {
  test("are declared as not required", () => {
    const sample = manifest(true);
    makeFeaturesOptional(sample);
    expect(sample.manifest["uses-feature"]).toEqual(optional);
  });

  test("replace an earlier declaration and keep other features", () => {
    const sample = manifest(true);
    const other = feature("android.hardware.touchscreen", "true");
    sample.manifest["uses-feature"] = [
      feature("android.hardware.camera", "true"),
      other,
    ];
    makeFeaturesOptional(sample);
    expect(sample.manifest["uses-feature"]).toEqual([other, ...optional]);
  });
});
