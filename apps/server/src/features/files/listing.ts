import type { Dirent } from "node:fs";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";

/** What lies in a folder: nothing when it is missing or cannot be read. */
export type ListFolder = (folder: string) => Promise<Dirent[]>;

export const listFolder: ListFolder = (folder) =>
  readdir(folder, { withFileTypes: true }).catch(() => []);

/**
 * A `listFolder` that asks the disk for each folder once, however often it is
 * asked itself. It never looks again, so it is for a single answer.
 */
export function listingOnce(): ListFolder {
  const listed = new Map<string, Promise<Dirent[]>>();
  return (folder) => {
    const path = resolve(folder);
    const entries = listed.get(path) ?? listFolder(path);
    listed.set(path, entries);
    return entries;
  };
}
