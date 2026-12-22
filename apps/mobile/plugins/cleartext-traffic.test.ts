import { describe, expect, test } from "vitest";
import { allowCleartextTraffic } from "./cleartext-traffic.ts";
import { manifest } from "./sample-android.ts";

describe("plain HTTP", () => {
  test("is allowed on the application", () => {
    const sample = manifest(true);
    allowCleartextTraffic(sample);
    expect(sample.manifest.application?.[0]?.$).toHaveProperty(
      ["android:usesCleartextTraffic"],
      "true",
    );
  });

  test("stops the build without an application", () => {
    expect(() => allowCleartextTraffic(manifest(false))).toThrow(
      "MainApplication",
    );
  });
});
