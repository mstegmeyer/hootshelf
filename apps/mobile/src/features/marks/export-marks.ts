import { Directory, File, Paths } from "expo-file-system";
import { shareMarkdown } from "../reader/reader-support";

// Only the last export is kept: by the next one, it has been handed on.
const exports = new Directory(Paths.cache, "exports");

/** Writes the export to a file of this name and opens the share sheet. */
export async function exportMarks(name: string, markdown: string) {
  clearExports();
  exports.create();
  const file = new File(exports, name.replaceAll("/", "-"));
  await file.write(markdown);
  await shareMarkdown(file.uri);
}

export function clearExports() {
  if (exports.exists) exports.delete();
}
