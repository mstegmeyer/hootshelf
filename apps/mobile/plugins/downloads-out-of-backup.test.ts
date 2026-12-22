import { describe, expect, test } from "vitest";
import { useBackupRules } from "./downloads-out-of-backup.ts";
import { manifest } from "./sample-android.ts";

describe("the backup rules", () => {
  test("are named on the application", () => {
    const sample = manifest(true);
    useBackupRules(sample);
    expect(sample.manifest.application?.[0]?.$).toMatchObject({
      "android:fullBackupContent": "@xml/backup_rules",
      "android:dataExtractionRules": "@xml/data_extraction_rules",
    });
  });

  test("stop the build without an application", () => {
    expect(() => useBackupRules(manifest(false))).toThrow("MainApplication");
  });
});
