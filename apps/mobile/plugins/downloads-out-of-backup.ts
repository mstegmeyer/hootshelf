import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withDangerousMod,
} from "expo/config-plugins";

const backupRules = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
  <exclude domain="file" path="downloads/"/>
  <exclude domain="file" path="ebooks/"/>
  <exclude domain="file" path="thumbnails/"/>
</full-backup-content>
`;

const dataExtractionRules = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
    <exclude domain="file" path="downloads/"/>
    <exclude domain="file" path="ebooks/"/>
    <exclude domain="file" path="thumbnails/"/>
  </cloud-backup>
  <device-transfer>
    <exclude domain="file" path="downloads/"/>
    <exclude domain="file" path="ebooks/"/>
    <exclude domain="file" path="thumbnails/"/>
  </device-transfer>
</data-extraction-rules>
`;

export function useBackupRules(
  manifest: AndroidConfig.Manifest.AndroidManifest,
) {
  const application =
    AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  application.$["android:fullBackupContent"] = "@xml/backup_rules";
  application.$["android:dataExtractionRules"] = "@xml/data_extraction_rules";
}

/**
 * Downloaded books and cached cover thumbnails can be fetched again, so
 * Android's backups and device transfers leave out their folders. iOS does
 * the same through excludeFromBackup in src/features/downloads/backup.ts.
 */
export const withDownloadsOutOfBackup: ConfigPlugin = (config) => {
  config = withDangerousMod(config, [
    "android",
    (config) => {
      const folder = join(
        config.modRequest.platformProjectRoot,
        "app/src/main/res/xml",
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "backup_rules.xml"), backupRules);
      writeFileSync(
        join(folder, "data_extraction_rules.xml"),
        dataExtractionRules,
      );
      return config;
    },
  ]);
  return withAndroidManifest(config, (config) => {
    useBackupRules(config.modResults);
    return config;
  });
};
