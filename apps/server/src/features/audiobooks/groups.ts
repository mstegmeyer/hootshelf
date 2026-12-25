import type { Dirent } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fold } from "@hootshelf/core";
import { ApiError } from "../../api/errors.ts";
import { isAudioFile } from "./read.ts";
import { filesIn } from "./staged.ts";
import { readTags, type Tags } from "./tags.ts";

// The audiobooks in the import folder, told apart by folder and by album.

export type AudioGroupFile = {
  /** Path in the import folder, `/`-separated. */
  path: string;
  size: number;
  /** Null when the file cannot be read. */
  tags: Tags | null;
};

/**
 * Files that are one audiobook: a folder with everything in it, or a single
 * file. `mixed` files are of several books that only the user can tell apart.
 */
export type AudioGroup = {
  /** Path in the import folder; a folder's ends with a slash. */
  key: string;
  kind: "folder" | "file" | "mixed";
  files: AudioGroupFile[];
};

const discFolder = /^(cd|dis[ck]|part|teil)[ _.-]*\d+$/i;
const discEnding = /[\s([,:-]*\b(cd|dis[ck]|part|teil)[ _.-]*\d+[)\]]*$/i;

const isHidden = (path: string) =>
  path.split("/").some((name) => name.startsWith("."));
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

async function readGroupFile(
  importDir: string,
  path: string,
): Promise<AudioGroupFile[]> {
  const file = join(importDir, path);
  const info = await stat(file).catch(() => null);
  if (!info) return [];
  const tags = await readTags(file).catch(() => null);
  return [{ path, size: info.size, tags }];
}

async function readGroupFiles(importDir: string, paths: string[]) {
  const files = [];
  for (const path of paths)
    files.push(...(await readGroupFile(importDir, path)));
  return files;
}

const holdOneAlbum = (files: AudioGroupFile[]) =>
  new Set(
    files.flatMap(({ tags }) =>
      tags?.album ? [fold(tags.album.replace(discEnding, ""))] : [],
    ),
  ).size <= 1;

type Wanted = {
  key: (key: string) => boolean;
  /** Whether a folder, whose path ends with a slash, may hold wanted keys. */
  folder: (path: string) => boolean;
};

/** The wanted groups below `folder`, which is "" or ends with a slash. */
async function* groupsIn(
  importDir: string,
  folder: string,
  wanted: Wanted,
): AsyncGenerator<AudioGroup> {
  const entries = (
    await readdir(join(importDir, folder), { withFileTypes: true }).catch(
      () => [] as Dirent[],
    )
  ).filter((entry) => !isHidden(entry.name));
  const own = entries
    .filter((entry) => entry.isFile() && isAudioFile(entry.name))
    .map((entry) => folder + entry.name);
  const folders = entries.filter((entry) => entry.isDirectory());

  let singles = own;
  if (folder !== "") {
    const below = (await filesIn(join(importDir, folder)))
      .filter((path) => isAudioFile(path) && !isHidden(path))
      .map((path) => folder + path)
      .sort(byName);
    if (below.length === 0) return;
    const areDiscs = folders
      .filter(({ name }) =>
        below.some((path) => path.startsWith(`${folder}${name}/`)),
      )
      .every(({ name }) => discFolder.test(name));
    if (own.length > 0 || areDiscs) {
      const files = await readGroupFiles(importDir, below);
      if (holdOneAlbum(files)) {
        if (files.length > 0 && wanted.key(folder)) {
          yield { key: folder, kind: "folder", files };
        }
        return;
      }
    }
    singles = own.filter((path) => /\.m4b$/i.test(path));
    const others = own.filter((path) => !singles.includes(path)).sort(byName);
    if (others.length > 0 && wanted.key(folder)) {
      const files = await readGroupFiles(importDir, others);
      yield { key: folder, kind: "mixed", files };
    }
  }

  const starts = [
    ...singles.map((start) => ({ start, isFolder: false })),
    ...folders.map(({ name }) => ({
      start: `${folder}${name}/`,
      isFolder: true,
    })),
  ].sort((a, b) => byName(a.start, b.start));
  for (const { start, isFolder } of starts) {
    if (isFolder) {
      if (wanted.folder(start)) yield* groupsIn(importDir, start, wanted);
    } else if (wanted.key(start)) {
      const files = await readGroupFile(importDir, start);
      if (files.length > 0) yield { key: start, kind: "file", files };
    }
  }
}

/** The groups whose key comes after `after`, in the order of their keys. */
export const audioGroupsAfter = (importDir: string, after: string) =>
  groupsIn(importDir, "", {
    key: (key) => key > after,
    folder: (path) => path > after || after.startsWith(path),
  });

/**
 * The group with this key, 404 when there is none. The key is only compared
 * with what the import folder holds, so it leads nowhere else.
 */
export async function findAudioGroup(importDir: string, key: string) {
  const wanted: Wanted = {
    key: (found) => found === key,
    folder: (path) => key.startsWith(path),
  };
  for await (const group of groupsIn(importDir, "", wanted)) return group;
  throw new ApiError(404, "not_found", "Not in the import folder");
}
