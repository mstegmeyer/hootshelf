export function excludeFromBackup(_uri: string): void {
  // Android leaves out files/downloads/, files/ebooks/, and files/thumbnails/
  // through the backup rules that plugins/downloads-out-of-backup.ts writes.
}
