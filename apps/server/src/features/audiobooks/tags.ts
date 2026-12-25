import { open } from "node:fs/promises";
import { commonLanguages } from "@hootshelf/core";
import { parseFile } from "music-metadata";
import { ApiError } from "../../api/errors.ts";
import { languageOf } from "../metadata/source.ts";
import { audioMediaType } from "./read.ts";

export type Tags = {
  title: string | null;
  album: string | null;
  artists: string[];
  year: number | null;
  /** Milliseconds, 0 when unknown. */
  duration: number;
  hasPicture: boolean;
  /** Tags of the domain `com.pilabor.tone`, which Libation writes. */
  tone: {
    subtitle?: string;
    language?: string;
    series?: string;
    part?: string;
    asin?: string;
  };
};

export type AudiobookDetails = {
  title: string;
  subtitle: string | null;
  authors: string[];
  publishedYear: number | null;
  language: string | null;
  series: { name: string; position: number | null } | null;
};

const toneIds = {
  subtitle: "----:com.pilabor.tone:SUBTITLE",
  language: "----:com.pilabor.tone:LANGUAGE",
  series: "----:com.pilabor.tone:SERIES",
  part: "----:com.pilabor.tone:PART",
  asin: "----:com.pilabor.tone:AUDIBLE_ASIN",
};

/**
 * Whether an MP4 file ends inside one of its parts, as while it is still being
 * copied. Its tags may come first and be whole already.
 */
async function isCutOff(file: string) {
  const handle = await open(file);
  try {
    const { size } = await handle.stat();
    const head = Buffer.alloc(16);
    let at = 0;
    while (at < size) {
      const { bytesRead } = await handle.read(head, 0, 16, at);
      if (bytesRead < 8) return true;
      const short = head.readUInt32BE(0);
      // 0 reaches to the end of the file, 1 has its size after the type.
      if (short === 0) return false;
      if (short === 1 && bytesRead < 16) return true;
      const length = short === 1 ? Number(head.readBigUInt64BE(8)) : short;
      if (length < 8) return true;
      at += length;
    }
    return at > size;
  } finally {
    await handle.close();
  }
}

/** Reads a file's tags only, so the length of some MP3s stays unknown. */
export async function readTags(file: string): Promise<Tags> {
  const metadata = await parseFile(file, { duration: false }).catch(() => null);
  const isWhole =
    metadata !== null &&
    (audioMediaType(file) !== "audio/mp4" || !(await isCutOff(file)));
  if (!isWhole) {
    throw new ApiError(400, "unreadable_file", "The file could not be read");
  }
  const { common, format, native } = metadata;
  const all = Object.values(native).flat();
  const tone: Tags["tone"] = {};
  for (const [key, id] of Object.entries(toneIds)) {
    const value = all.find((tag) => tag.id === id)?.value;
    if (typeof value === "string" && value.trim()) {
      tone[key as keyof typeof toneIds] = value.trim();
    }
  }
  return {
    title: common.title?.trim() || null,
    album: common.album?.trim() || null,
    artists: common.artists ?? (common.artist ? [common.artist] : []),
    year: common.year ?? null,
    duration: Math.round((format.duration ?? 0) * 1000) || 0,
    hasPicture: Boolean(common.picture?.length),
    tone,
  };
}

const unabridged = new RegExp(
  `\\s*[([](?:${[
    "unabridged",
    "ungekürzt",
    "ungekürzte ausgabe",
    "version intégrale",
    "texte intégral",
    "íntegro",
    "versión íntegra",
    "integrale",
    "versione integrale",
    "onverkort",
  ].join("|")})[)\\]]\\s*$`,
  "iu",
);

const withoutUnabridged = (title: string) =>
  title.normalize("NFC").replace(unabridged, "");

const withoutAudibleId = (name: string) =>
  name.replace(/\s*\[[A-Z0-9]{10}\]$/i, "") || name;

const englishNames = new Intl.DisplayNames("en", { type: "language" });
const codesByName = new Map<string, string>(
  commonLanguages.map((code) => [
    (englishNames.of(code) ?? code).toLowerCase(),
    code,
  ]),
);

function languageCode(language: string | undefined) {
  if (!language) return null;
  const known = codesByName.get(language.toLowerCase());
  if (known) return known;
  // Longer words would pass as codes too.
  return /^[a-z]{2,3}$/i.test(language) ? languageOf(language) : null;
}

const positionOf = (part: string | undefined) =>
  part && /^\d+(\.\d+)?$/.test(part) ? Number(part) : null;

/** The book its first file's tags describe; `fallbackName` is its folder or file. */
export function describeAudiobook(
  first: Tags,
  fallbackName: string,
  fileCount: number,
): AudiobookDetails {
  const { tone } = first;
  const isFromLibation = Object.keys(tone).length > 0;
  // Libation cleans the title and leaves the album as Audible wrote it, but
  // the title of a file of several is a chapter's.
  const tagged =
    fileCount > 1
      ? first.album
      : isFromLibation
        ? (first.title ?? first.album)
        : (first.album ?? first.title);
  return {
    title:
      withoutUnabridged(tagged ?? "") ||
      withoutUnabridged(withoutAudibleId(fallbackName)) ||
      fallbackName,
    subtitle: tone.subtitle ?? null,
    authors: first.artists
      .flatMap((artist) => (isFromLibation ? artist.split(",") : [artist]))
      .map((author) => author.trim())
      .filter((author) => author !== ""),
    publishedYear: first.year,
    language: languageCode(tone.language),
    series: tone.series
      ? { name: tone.series, position: positionOf(tone.part) }
      : null,
  };
}
