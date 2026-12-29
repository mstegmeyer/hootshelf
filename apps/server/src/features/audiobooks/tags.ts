import { commonLanguages } from "@hootshelf/core";
import { type IAudioMetadata, parseFile } from "music-metadata";
import { ApiError } from "../../api/errors.ts";
import { languageOf } from "../metadata/source.ts";

export type Tags = {
  title: string | null;
  album: string | null;
  artists: string[];
  narrators: string[];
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
  narrators: string[];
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

/** What a book takes, checked here too because tags get to it unchecked. */
export const narratorLimits = { length: 200, count: 100 };

/** Libation joins several names with commas; in other files a comma is part of one. */
const namesOf = (values: string[], isList: boolean) =>
  values
    .flatMap((value) => (isList ? value.split(",") : [value]))
    .map((name) => name.trim())
    .filter((name) => name !== "");

/**
 * Whom a file names as its narrators: an M4B in `©nrt`, else in `©wrt`, an MP3
 * as its composer. `common.composer` of music-metadata comes back empty.
 */
export function narratorsOf(native: IAudioMetadata["native"]) {
  const all = Object.values(native).flat();
  const valuesOf = (...ids: string[]) =>
    all.flatMap(({ id, value }) =>
      ids.includes(id) && typeof value === "string" ? [value] : [],
    );
  const isFromLibation = all.some(({ id }) =>
    id.startsWith("----:com.pilabor.tone:"),
  );
  for (const ids of [["©nrt"], ["©wrt"], ["TCOM", "TCM"]]) {
    const names = valuesOf(...ids)
      // A value too long to be one name is a list, whoever wrote it.
      .flatMap((value) =>
        namesOf(
          [value],
          isFromLibation || value.trim().length > narratorLimits.length,
        ),
      )
      .map((name) => name.slice(0, narratorLimits.length).trim());
    if (names.length > 0) {
      return [...new Set(names)].slice(0, narratorLimits.count);
    }
  }
  return [];
}

/** Reads a file's tags only, so the length of some MP3s stays unknown. */
export async function readTags(file: string): Promise<Tags> {
  let metadata: Awaited<ReturnType<typeof parseFile>>;
  try {
    metadata = await parseFile(file, { duration: false });
  } catch {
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
    narrators: narratorsOf(native),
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

const discEnding = (words: string) =>
  new RegExp(
    `[\\s([,:-]*\\b(?:${words})[ _.-]*\\d+(?:\\s*(?:of|von|de|di|van|/)\\s*\\d+)?\\s*[)\\]]*$`,
    "i",
  );
const endsWithDisc = discEnding("cd|dis[ck]");
const endsWithDiscOrPart = discEnding("cd|dis[ck]|part|teil");

/**
 * An album without what tells the discs of a set apart. "Part 1" may belong to
 * the title, so it goes only when the files lie in a folder per disc.
 */
export const setTitle = (album: string, areDiscs: boolean) =>
  withoutUnabridged(album).replace(
    areDiscs ? endsWithDiscOrPart : endsWithDisc,
    "",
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
  areDiscs = false,
): AudiobookDetails {
  const { tone } = first;
  const isFromLibation = Object.keys(tone).length > 0;
  // Libation cleans the title and leaves the album as Audible wrote it, but
  // the title of a file of several is a chapter's.
  const tagged =
    fileCount > 1
      ? first.album && setTitle(first.album, areDiscs)
      : isFromLibation
        ? (first.title ?? first.album)
        : (first.album ?? first.title);
  return {
    title:
      withoutUnabridged(tagged ?? "") ||
      withoutUnabridged(withoutAudibleId(fallbackName)) ||
      fallbackName,
    subtitle: tone.subtitle ?? null,
    authors: namesOf(first.artists, isFromLibation),
    narrators: first.narrators,
    publishedYear: first.year,
    language: languageCode(tone.language),
    series: tone.series
      ? { name: tone.series, position: positionOf(tone.part) }
      : null,
  };
}
