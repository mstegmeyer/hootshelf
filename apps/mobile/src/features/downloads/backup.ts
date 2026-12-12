import { requireNativeModule } from "expo";

export function excludeFromBackup(uri: string): void {
  // Looked up here, not at import, so that a build without the module starts.
  requireNativeModule<{ excludeFromBackup(uri: string): void }>(
    "BackupExclusion",
  ).excludeFromBackup(uri);
}
