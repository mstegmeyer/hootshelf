import { describe, expect, test } from "vitest";
import { declareAndroidAuto } from "./android-auto.ts";
import { manifest } from "./sample-android.ts";

describe("Android Auto's metadata", () => {
  test("is declared once", () => {
    const sample = manifest(true);
    declareAndroidAuto(sample);
    declareAndroidAuto(sample);
    expect(sample.manifest.application?.[0]).toHaveProperty("meta-data", [
      {
        $: {
          "android:name": "com.google.android.gms.car.application",
          "android:resource": "@xml/automotive_app_desc",
        },
      },
    ]);
  });

  test("stops the build without an application", () => {
    expect(() => declareAndroidAuto(manifest(false))).toThrow(
      "MainApplication",
    );
  });
});
