import { stat } from "node:fs/promises";
import { join, posix } from "node:path";
import { fold } from "@hootshelf/core";
import { ApiError } from "../../api/errors.ts";
import { isSystemFile } from "../files/common.ts";
import { type ListFolder, listFolder } from "../files/listing.ts";
import { isAudioFile } from "./read.ts";
import { filesIn } from "./staged.ts";
import { areDiscFolders, readTags, setTitle, type Tags } from "./tags.ts";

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
 * file. The user has to sort `mixed` files, which are of several books, and a
 * `crowded` folder, which holds other books beside the audiobook's files.
 */
export type AudioGroup = {
  /** Path in the import folder; a folder's ends with a slash. */
  key: string;
  kind: "folder" | "file" | "mixed" | "crowded";
  /** Whether the files lie in a folder per disc. */
  areDiscs?: boolean;
  files: AudioGroupFile[];
};

/** What may lie beside an audiobook's tracks and move along with them. */
const companion =
  /\.(jpe?g|png|webp|gif|pdf|txt|md|nfo|cue|json|opf|xml|html?|url|log|m3u8?|lrc|csv|vtt)$/i;

const isM4b = (path: string) => /\.m4b$/i.test(path);
const isHidden = (path: string) =>
  path.split("/").some((name) => name.startsWith("."));
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// A folder with hundreds of files is looked at again for each one's cover and
// import, so what is known of an unchanged file is kept.
const knownTags = new Map<string, { version: string; tags: Tags }>();
const maxKnownTags = 5000;

async function tagsOf(file: string, version: string) {
  const known = knownTags.get(file);
  if (known?.version === version) return known.tags;
  const tags = await readTags(file).catch(() => null);
  knownTags.delete(file);
  if (tags) knownTags.set(file, { version, tags });
  if (knownTags.size > maxKnownTags) {
    for (const oldest of knownTags.keys()) {
      knownTags.delete(oldest);
      break;
    }
  }
  return tags;
}

async function readGroupFile(
  importDir: string,
  path: string,
): Promise<AudioGroupFile[]> {
  const file = join(importDir, path);
  const info = await stat(file).catch(() => null);
  if (!info) return [];
  const tags = await tagsOf(file, `${info.size} ${info.mtimeMs}`);
  return [{ path, size: info.size, tags }];
}

/** How `groupsIn` looks at the import folder. */
type Look = {
  list: ListFolder;
  /** The file at a path in the import folder; none when it is gone. */
  read: (importDir: string, path: string) => Promise<AudioGroupFile[]>;
};

const thorough: Look = { list: listFolder, read: readGroupFile };

async function readGroupFiles(look: Look, importDir: string, paths: string[]) {
  const files = [];
  for (const path of paths) files.push(...(await look.read(importDir, path)));
  return files;
}

/** Whether nothing in the tags says that the files are of several books. */
function areOneBook(files: AudioGroupFile[], areDiscs: boolean) {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const { path, tags } of files) {
    if (tags?.tone.asin) ids.add(tags.tone.asin);
    // M4Bs are whole books more often than chapters.
    const name = tags?.album ?? (isM4b(path) ? tags?.title : null);
    if (name) names.add(fold(setTitle(name, areDiscs)));
  }
  return ids.size <= 1 && names.size <= 1;
}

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
  look = thorough,
): AsyncGenerator<AudioGroup> {
  const entries = (await look.list(join(importDir, folder))).filter(
    (entry) => !isHidden(entry.name),
  );
  const own = entries
    .filter((entry) => entry.isFile() && isAudioFile(entry.name))
    .map((entry) => folder + entry.name);
  const folders = entries.filter((entry) => entry.isDirectory());

  let singles = own;
  if (folder !== "") {
    const all = await filesIn(join(importDir, folder), "", look.list);
    const below = all
      .filter((path) => isAudioFile(path) && !isHidden(path))
      .map((path) => folder + path)
      .sort(byName);
    if (below.length === 0) return;
    const namesBelow = new Set(
      below.map((path) => path.slice(folder.length).split("/", 1)[0]),
    );
    const withAudio = folders.filter(({ name }) => namesBelow.has(name));
    const areDiscs = areDiscFolders(withAudio.map(({ name }) => name));
    const isCrowded = all.some(
      (path) =>
        !companion.test(path) &&
        !isSystemFile(path) &&
        (!isAudioFile(path) || isHidden(path)),
    );
    const isAlone = own.length === 1 && below.length === 1;
    if ((own.length > 0 || areDiscs) && !(isCrowded && isAlone)) {
      const files = await readGroupFiles(look, importDir, below);
      if (areOneBook(files, areDiscs)) {
        if (files.length > 0 && wanted.key(folder)) {
          const kind = isCrowded ? "crowded" : "folder";
          yield { key: folder, kind, areDiscs, files };
        }
        return;
      }
    }
    singles = isAlone ? own : own.filter(isM4b);
    const others = isAlone
      ? []
      : own.filter((path) => !isM4b(path)).sort(byName);
    if (others.length > 0 && wanted.key(folder)) {
      const files = await readGroupFiles(look, importDir, others);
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
      if (wanted.folder(start)) yield* groupsIn(importDir, start, wanted, look);
    } else if (wanted.key(start)) {
      const files = await look.read(importDir, start);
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

const untagged: Tags = {
  title: null,
  album: null,
  artists: [],
  narrators: [],
  year: null,
  description: null,
  genres: [],
  duration: 0,
  hasPicture: false,
  tone: {},
};

/**
 * The groups as far as names tell them, without a look into any file, so good
 * for counting alone. An M4B's file name stands in for its title, which makes
 * a book in several M4Bs several groups. Other files' names tell no book, so a
 * folder with audio files directly in it is one group with everything below
 * it, unless M4Bs in there have different names.
 */
export const audioGroupsByName = (importDir: string, list: ListFolder) =>
  groupsIn(
    importDir,
    "",
    { key: () => true, folder: () => true },
    {
      list,
      read: async (_, path) => {
        const title = isM4b(path) ? posix.parse(path).name : null;
        return [{ path, size: 0, tags: title ? { ...untagged, title } : null }];
      },
    },
  );

/** The group that `groupsIn` yields with this key, if any. */
async function groupWithKey(importDir: string, key: string) {
  const wanted: Wanted = {
    key: (found) => found === key,
    folder: (path) => key.startsWith(path),
  };
  for await (const group of groupsIn(importDir, "", wanted)) return group;
}

/**
 * The group with this key, 404 when there is none. The key is only compared
 * with what the import folder holds, so it leads nowhere else.
 */
export async function findAudioGroup(
  importDir: string,
  key: string,
): Promise<AudioGroup> {
  const group = await groupWithKey(importDir, key);
  if (group) return group;
  // M4Bs listed one by one can look like one book once others of their folder
  // are imported.
  if (isM4b(key)) {
    const folder = await groupWithKey(importDir, `${posix.dirname(key)}/`);
    const file = folder?.files.find(({ path }) => path === key);
    if (file) return { key, kind: "file", files: [file] };
  }
  throw new ApiError(404, "not_found", "Not in the import folder");
}
