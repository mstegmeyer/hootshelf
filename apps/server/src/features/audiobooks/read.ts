import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname } from "node:path";
import { parseFile } from "music-metadata";
import { ApiError } from "../../api/errors.ts";

const mediaTypes: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".m4b": "audio/mp4",
};

const extensionOf = (name: string) => extname(name).toLowerCase();

export const isAudioFile = (name: string) => extensionOf(name) in mediaTypes;

export const audioMediaType = (name: string) =>
  mediaTypes[extensionOf(name)] ?? "application/octet-stream";

export type TrackInfo = {
  path: string;
  size: number;
  duration: number;
  sha256: string;
  title: string;
  disc: number | null;
  number: number | null;
  chapters: { title: string; start: number }[];
  album: string | null;
  artists: string[];
  year: number | null;
};

export type Layout = {
  duration: number;
  size: number;
  sha256: string;
  tracks: {
    path: string;
    size: number;
    duration: number;
    sha256: string;
    title: string;
  }[];
  chapters: { title: string; start: number }[];
};

export function sha256OfFile(file: string) {
  return new Promise<string>((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("error", reject)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")));
  });
}

const milliseconds = (seconds: number) => Math.round(seconds * 1000);

export async function readTrack(
  file: string,
  path: string,
): Promise<TrackInfo> {
  let metadata: Awaited<ReturnType<typeof parseFile>>;
  try {
    metadata = await parseFile(file, {
      duration: true,
      includeChapters: true,
    });
  } catch {
    throw new ApiError(
      400,
      "unsupported_file",
      `Audio file ${path} could not be read`,
    );
  }
  const [size, sha256] = await Promise.all([
    stat(file).then((s) => s.size),
    sha256OfFile(file),
  ]);
  const { common, format } = metadata;
  const duration =
    format.duration !== undefined && Number.isFinite(format.duration)
      ? Math.max(0, milliseconds(format.duration))
      : 0;
  const artists = common.artists?.length
    ? common.artists
    : common.artist
      ? [common.artist]
      : [];
  return {
    path,
    size,
    duration,
    sha256,
    title: common.title?.trim() ?? "",
    disc: common.discNumber ?? null,
    number: common.trackNumber ?? null,
    chapters: (common.chapters ?? format.chapters ?? []).map((chapter) => ({
      title: chapter.title,
      start: milliseconds(chapter.start / (chapter.timeScale ?? 1)),
    })),
    album: common.album ?? null,
    artists,
    year: common.year ?? null,
  };
}

const naturally = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

function inOrder(tracks: TrackInfo[]) {
  const tagged = tracks.every((track) => track.number !== null);
  return [...tracks].sort((a, b) =>
    tagged
      ? (a.disc ?? 0) - (b.disc ?? 0) ||
        (a.number ?? 0) - (b.number ?? 0) ||
        naturally(a.path, b.path)
      : naturally(a.path, b.path),
  );
}

const fileTitle = (path: string) => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
};

export function layoutOf(tracks: TrackInfo[]): Layout {
  const ordered = inOrder(tracks);
  const chapters: Layout["chapters"] = [];
  let offset = 0;
  for (const track of ordered) {
    const title = track.title || fileTitle(track.path);
    if (track.chapters.length === 0) {
      chapters.push({ title, start: offset });
    }
    for (const chapter of track.chapters) {
      chapters.push({ title: chapter.title, start: offset + chapter.start });
    }
    offset += track.duration;
  }
  return {
    duration: offset,
    size: ordered.reduce((sum, track) => sum + track.size, 0),
    sha256: createHash("sha256")
      .update(ordered.map((track) => track.sha256).join("\n"))
      .digest("hex"),
    tracks: ordered.map((track) => ({
      path: track.path,
      size: track.size,
      duration: track.duration,
      sha256: track.sha256,
      title: track.title || fileTitle(track.path),
    })),
    chapters,
  };
}

/**
 * The bytes of the picture inside a track. Its tags' media type is not
 * passed on: they are the file's word, not what the bytes are.
 */
export async function coverOf(file: string): Promise<Uint8Array | null> {
  try {
    const { common } = await parseFile(file);
    return common.picture?.[0]?.data ?? null;
  } catch {
    return null;
  }
}
