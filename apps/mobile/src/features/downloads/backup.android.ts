export function excludeFromBackup(_uri: string): void {
  // Android leaves out files/ebooks/ through the backup rules that
  // withEbooksOutOfBackup in app.config.ts writes.
}
