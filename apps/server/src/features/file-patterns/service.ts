import {
  checkPattern,
  defaultPatterns,
  type FilePatterns,
  patternKinds,
} from "@hootshelf/core";
import type { Db } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";

const key = "files.patterns";
type MetaStore = Pick<Db, "select" | "insert">;

function parse(stored: string): FilePatterns | null {
  try {
    const patterns = JSON.parse(stored) as FilePatterns;
    const valid = patternKinds.every(
      (kind) =>
        typeof patterns[kind] === "string" &&
        checkPattern(kind, patterns[kind]) === null,
    );
    return valid ? patterns : null;
  } catch {
    return null;
  }
}

/** The patterns the household's files are named by. */
export function getFilePatterns(db: MetaStore): FilePatterns {
  const stored = getMeta(db, key);
  return (stored && parse(stored)) || defaultPatterns;
}

export function storeFilePatterns(db: MetaStore, patterns: FilePatterns): void {
  setMeta(db, key, JSON.stringify(patterns));
}
