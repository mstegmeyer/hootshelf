import { type FilePatterns, patternKinds } from "@hootshelf/core";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import type { Deps } from "../../deps.ts";
import {
  findMoves,
  isNameCheckUnfinished,
  nameCheckStatus,
  queueNameCheck,
} from "../files/check-names.ts";
import { getFilePatterns, storeFilePatterns } from "./service.ts";

/** The stored patterns, with how far the files have followed them. */
export function getFilePatternSettings(db: Db) {
  return { patterns: getFilePatterns(db), ...nameCheckStatus(db) };
}

/** What saving `patterns` would move, with one of the moves as an example. */
export async function previewFilePatterns(
  { db, paths }: Pick<Deps, "db" | "paths">,
  patterns: FilePatterns,
) {
  const { moves } = await findMoves(db, paths, patterns);
  const [first] = moves;
  const audiobooks = moves.filter(({ kind }) => kind === "audiobook").length;
  return {
    ebooks: moves.length - audiobooks,
    audiobooks,
    example: first ? { from: first.from, to: first.to } : null,
  };
}

/**
 * Stores the patterns and starts moving the files. Without a wait in it, so
 * that no other save gets between the check for a run and the start of one.
 */
export function updateFilePatterns(
  deps: Pick<Deps, "db" | "paths" | "config">,
  patterns: FilePatterns,
) {
  const { db, config } = deps;
  if (config.demo) {
    throw new ApiError(
      403,
      "demo_locked",
      "File patterns cannot be changed in the demo",
    );
  }
  const { moving, notMoved } = nameCheckStatus(db);
  if (moving) {
    throw new ApiError(409, "files_moving", "Files are still being moved");
  }
  const stored = getFilePatterns(db);
  const isStored = patternKinds.every(
    (kind) => stored[kind] === patterns[kind],
  );
  if (!isStored || notMoved > 0 || isNameCheckUnfinished(db)) {
    db.transaction(() => {
      storeFilePatterns(db, patterns);
      queueNameCheck(deps);
    });
  }
  return getFilePatternSettings(db);
}
