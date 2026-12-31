import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, dirname, extname, join, posix } from "node:path";
import { readTranscript, type TranscriptLine } from "@hootshelf/core";
import { parseFile } from "music-metadata";
import { ApiError, fsErrorCode } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { assertNotInLibrary, caseless } from "../files/common.ts";
import { maxTranscriptBytes } from "../transcripts/store.ts";
import {
  coverOf,
  isAudioFile,
  type Layout,
  layoutOf,
  readTrack,
  withoutAudioEnding,
} from "./read.ts";
import {
  type AudiobookDetails,
  areDiscFolders,
  describeAudiobook,
  readTags,
} from "./tags.ts";

/** An audiobook that waits to be added: an import entry, or the files of an upload. */
export type Entry = { name: string; path: string; single: boolean };

export type Staged = {
  name: string;
  root: string;
  single: boolean;
  layout: Layout;
  candidate: AudiobookDetails;
  coverFile: string | null;
  /** From VTT files beside the tracks, as paths below `root`, as they were read. */
  transcript: {
    files: string[];
    sha256: string[];
    lines: TranscriptLine[];
  } | null;
};

const notStaged = () => new ApiError(404, "not_found", "Audiobook not found");

const isPlainName = (name: string) =>
  name !== "" &&
  name !== "." &&
  name !== ".." &&
  !/[/\\]/.test(name) &&
  !name.includes("\0");

/** The entry of the import folder with this name; 404 when there is none. */
export async function importEntry(
  { importDir }: Pick<Paths, "importDir">,
  name: string,
): Promise<Entry> {
  if (!isPlainName(name)) throw notStaged();
  const path = join(importDir, name);
  const found = await stat(path).catch(() => null);
  if (!found) throw notStaged();
  return { name, path, single: found.isFile() };
}

/** The files of an upload's folder, as one audiobook. */
export const uploadEntry = (folder: string): Entry => ({
  name: "Audiobook",
  path: folder,
  single: false,
});

/** Every file below `folder`, hidden ones and `.part` files too. */
export async function filesIn(folder: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(join(folder, prefix), {
    withFileTypes: true,
  }).catch(() => [] as Dirent[]);
  const found: string[] = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await filesIn(folder, path)));
    else if (entry.isFile()) found.push(path);
  }
  return found;
}

async function audioFilesIn(folder: string, prefix = ""): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await readdir(join(folder, prefix), { withFileTypes: true });
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await audioFilesIn(folder, path)));
    else if (entry.isFile() && isAudioFile(entry.name)) found.push(path);
  }
  return found;
}

const entryFiles = (entry: Entry) =>
  entry.single
    ? isAudioFile(entry.name)
      ? [entry.name]
      : []
    : audioFilesIn(entry.path);

const entryRoot = (entry: Entry) =>
  entry.single ? dirname(entry.path) : entry.path;

/** The entry's audio files, as paths below `root`. */
export async function audioOf(entry: Entry) {
  return {
    root: entryRoot(entry),
    files: await entryFiles(entry),
  };
}

async function quickDuration(file: string) {
  try {
    const { format } = await parseFile(file, { duration: false });
    return Math.round((format.duration ?? 0) * 1000);
  } catch {
    return 0;
  }
}

export async function listImport(paths: Pick<Paths, "importDir">) {
  const names = await readdir(paths.importDir).catch(() => [] as string[]);
  const items: {
    name: string;
    files: number;
    size: number;
    duration: number;
  }[] = [];
  for (const name of names.sort()) {
    if (name.startsWith(".")) continue;
    const entry = await importEntry(paths, name).catch(() => null);
    if (!entry) continue;
    const { root, files } = await audioOf(entry);
    if (files.length === 0) continue;
    let size = 0;
    let duration = 0;
    let count = 0;
    for (const file of files) {
      const info = await stat(join(root, file)).catch((error) => {
        if (fsErrorCode(error) === "ENOENT") return null;
        throw error;
      });
      if (!info) continue;
      size += info.size;
      duration += await quickDuration(join(root, file));
      count += 1;
    }
    if (count === 0) continue;
    items.push({
      name,
      files: count,
      size,
      duration,
    });
  }
  return items;
}

const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export async function coverImageIn(folder: string) {
  const names = await readdir(folder).catch(() => [] as string[]);
  const image = names
    .sort()
    .find(
      (name) =>
        /^(cover|folder)\./i.test(name) &&
        imageExtensions.has(extname(name).toLowerCase()),
    );
  return image ? join(folder, image) : null;
}

/** Whether a line that looks like a cue's timing has text below it. */
function hasCueWithText(vtt: string) {
  const lines = vtt.split("\n");
  return lines.some(
    (line, i) => line.includes("-->") && !!lines[i + 1]?.trim(),
  );
}

/**
 * The transcript in the VTT files beside the tracks, when there is one for
 * every track and all can be read; else null, and they are files like others.
 */
async function transcriptBeside(
  root: string,
  { tracks }: Layout,
): Promise<Staged["transcript"]> {
  try {
    // Per folder, its files by their `caseless` names.
    const listed = new Map<string, Map<string, string>>();
    const files: string[] = [];
    for (const { path } of tracks) {
      const folder = posix.dirname(path);
      let names = listed.get(folder);
      if (!names) {
        const entries = await readdir(join(root, folder), {
          withFileTypes: true,
        });
        names = new Map(
          entries
            .filter((it) => it.isFile())
            .map((it) => [caseless(it.name), it.name]),
        );
        listed.set(folder, names);
      }
      const find = (stem: string) => names.get(caseless(`${stem}.vtt`));
      const found =
        find(withoutAudioEnding(basename(path))) ?? find(basename(path));
      if (!found) return null;
      files.push(posix.join(folder, found));
    }
    if (new Set(files).size < files.length) return null;
    let size = 0;
    for (const file of files) size += (await stat(join(root, file))).size;
    if (size > maxTranscriptBytes) return null;

    const sha256: string[] = [];
    const texts: { name: string; text: string }[] = [];
    for (const [i, file] of files.entries()) {
      const bytes = await readFile(join(root, file));
      sha256.push(createHash("sha256").update(bytes).digest("hex"));
      texts.push({
        // Named after its track, so that each can only be that one's.
        name: `${tracks[i]?.path}.vtt`,
        // Throws for another encoding, whose letters would be lost.
        text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      });
    }
    const read = readTranscript(
      texts,
      tracks.map(({ path, duration }) => ({ name: path, duration })),
    );
    if ("refused" in read) return null;
    // Cues that have text but cannot be read would be lost with the file.
    const isUnread = read.parts.some(
      ({ lines }, i) => lines === 0 && hasCueWithText(texts[i]?.text ?? ""),
    );
    return isUnread ? null : { files, sha256, lines: read.lines };
  } catch {
    return null;
  }
}

/** Reads every track of the entry and refuses what the library has. */
export async function readStaged(db: Db, entry: Entry): Promise<Staged> {
  const { root, files } = await audioOf(entry);
  if (files.length === 0) throw notStaged();
  const tracks = [];
  for (const file of files)
    tracks.push(await readTrack(join(root, file), file));
  const layout = layoutOf(tracks);
  assertNotInLibrary(
    db,
    "audio",
    layout.tracks.map((track) => track.sha256),
  );

  const [first = ""] = layout.tracks.map(({ path }) => path);
  const discs = files
    .map((file) => posix.dirname(file))
    .filter((folder) => folder !== ".");
  const withPicture = await firstWithPicture(root, layout);
  const entryTitle = entry.single
    ? entry.name.slice(0, entry.name.length - extname(entry.name).length)
    : entry.name;
  return {
    name: entry.name,
    root,
    single: entry.single,
    layout,
    candidate: describeAudiobook(
      await readTags(join(root, first)),
      entryTitle,
      files.length,
      areDiscFolders(discs.map((folder) => posix.basename(folder))),
    ),
    coverFile: withPicture ?? (entry.single ? null : await coverImageIn(root)),
    transcript: await transcriptBeside(root, layout),
  };
}

async function firstWithPicture(root: string, layout: Layout) {
  for (const track of layout.tracks) {
    const file = join(root, track.path);
    if (await coverOf(file).catch(() => null)) return file;
  }
  return null;
}

/**
 * The cover to give the book, a picture inside a track, else an image file;
 * as bytes, which may be anything.
 */
export async function stagedCover(staged: Staged) {
  if (!staged.coverFile) return null;
  const embedded = await coverOf(staged.coverFile).catch(() => null);
  if (embedded) return embedded;
  return new Uint8Array(await readFile(staged.coverFile));
}
