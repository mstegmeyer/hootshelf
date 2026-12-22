import { describe, expect, test } from "vitest";
import { mainActivity, manifest } from "./sample-android.ts";
import { addShareFilter, handleShareIntents } from "./share-target-android.ts";

describe("Android's share target", () => {
  test("filters for shared text and converts the intent, once", () => {
    const sample = manifest(true);
    addShareFilter(sample);
    addShareFilter(sample);
    expect(sample.manifest.application?.[0]?.activity?.[0]).toHaveProperty(
      "intent-filter.length",
      1,
    );
    const patched = handleShareIntents(mainActivity, "kt");
    expect(patched).toContain(
      "convertShareIntent(intent)?.let { setIntent(it) }\n    super.onCreate",
    );
    expect(handleShareIntents(patched, "kt")).toBe(patched);
  });

  test("stops the build without the activity or its onCreate", () => {
    expect(() => addShareFilter(manifest(true, false))).toThrow("MainActivity");
    expect(() => handleShareIntents("class MainActivity {}", "kt")).toThrow(
      "no super.onCreate",
    );
  });
});
