import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { migrationsFolder } from "../config.ts";

/** Copies to `folder` the migrations before `tag`. */
export function copyMigrationsBefore(folder: string, tag: string) {
  cpSync(migrationsFolder, folder, { recursive: true });
  const journalPath = join(folder, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8"));
  const cutoff = journal.entries.findIndex(
    (entry: { tag: string }) => entry.tag === tag,
  );
  if (cutoff < 1) throw new Error(`No migration before ${tag}`);
  journal.entries = journal.entries.slice(0, cutoff);
  writeFileSync(journalPath, JSON.stringify(journal));
}
