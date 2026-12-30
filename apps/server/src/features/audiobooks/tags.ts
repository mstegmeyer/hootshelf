import { commonLanguages, normalizeIsbn } from "@hootshelf/core";
import { type IAudioMetadata, parseFile } from "music-metadata";
import { ApiError } from "../../api/errors.ts";
import { withoutTags } from "../books/epub.ts";
import { authorsOf, bookLimits, cut, namesOf } from "../books/limits.ts";
import { languageOf } from "../metadata/source.ts";

export type Tags = {
  title: string | null;
  album: string | null;
  artists: string[];
  narrators: string[];
  year: number | null;
  description: string | null;
  genres: string[];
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
  description: string | null;
  /** The files' genres in their own words; what the book's genre is guessed from. */
  categories: string[];
  language: string | null;
  isbn13: string | null;
  series: { name: string; position: number | null } | null;
};

const toneIds = {
  subtitle: "----:com.pilabor.tone:SUBTITLE",
  language: "----:com.pilabor.tone:LANGUAGE",
  series: "----:com.pilabor.tone:SERIES",
  part: "----:com.pilabor.tone:PART",
  asin: "----:com.pilabor.tone:AUDIBLE_ASIN",
};

const introduction = [
  "introduction|foreword|preface|afterword",
  "einleitung|einführung|vorwort|nachwort",
  "préface|avant-propos|postface",
  "introducción|prólogo|prefacio|epílogo",
  "introduzione|prefazione|postfazione",
  "inleiding|voorwoord|nawoord",
].join("|");
const onlyIntroduces = new RegExp(
  `(?:\\s[-–—]\\s*(?:${introduction})|[([](?:${introduction})[)\\]])\\s*$`,
  "iu",
);

/**
 * Audible lists who wrote or read only an introduction among the others, as
 * "Bob Writer - introduction". They are left out unless there is nobody else.
 */
function withoutIntroducers(names: string[]) {
  const others = names.filter(
    (name) => !onlyIntroduces.test(name.normalize("NFC")),
  );
  return others.length > 0 ? others : names;
}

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
  // Libation joins several names with commas.
  const isFromLibation = all.some(({ id }) =>
    id.startsWith("----:com.pilabor.tone:"),
  );
  for (const ids of [["©nrt"], ["©wrt"], ["TCOM", "TCM"]]) {
    const { length, count } = bookLimits.narrators;
    const names = namesOf(valuesOf(...ids), length, isFromLibation);
    if (names.length > 0) {
      return [...new Set(withoutIntroducers(names))].slice(0, count);
    }
  }
  return [];
}

/**
 * What a file says the book is about. The comment is left out: many programs
 * note there how they made the file.
 */
function descriptionOf({ common, native }: IAudioMetadata) {
  // Libation, as Audible, uses an atom that music-metadata does not know.
  const audible = Object.values(native)
    .flat()
    .find(({ id }) => id === "©des")?.value;
  const text =
    common.longDescription ??
    common.description?.join("\n") ??
    (typeof audible === "string" ? audible : "");
  const plain = /<\/?[a-z][^<>]*>/i.test(text) ? withoutTags(text) : text;
  return cut(plain, bookLimits.description) ?? null;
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
    title: cut(common.title, bookLimits.title) ?? null,
    album: cut(common.album, bookLimits.title) ?? null,
    artists: common.artists ?? (common.artist ? [common.artist] : []),
    narrators: narratorsOf(native),
    year: common.year ?? null,
    description: descriptionOf(metadata),
    genres: (common.genres ?? [])
      .flatMap((genres) => genres.split(/[,;/]/))
      .map((genre) => genre.trim())
      .filter((genre) => genre !== ""),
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

/** A title without the subtitle at its end, which albums have there. */
function withoutSubtitle(title: string, subtitle: string | undefined) {
  if (!subtitle || !title.toLowerCase().endsWith(subtitle.toLowerCase())) {
    return title;
  }
  const [, main] =
    /^(.*\S)\s*(?::|\s[-–—])\s+$/u.exec(title.slice(0, -subtitle.length)) ?? [];
  return main ?? title;
}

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

/** Null for a position that a book does not take. */
const positionOf = (part: string | undefined) =>
  part && /^\d+(\.\d+)?$/.test(part) && Number(part) <= 10_000
    ? Number(part)
    : null;

/** Whether the folders that a set's files lie in are its discs. */
export const areDiscFolders = (names: string[]) =>
  names.length > 0 &&
  names.every((name) => /^(cd|dis[ck]|part|teil)[ _.-]*\d+$/i.test(name));

/** The book its first file's tags describe; `fallbackName` is its folder or file. */
export function describeAudiobook(
  first: Tags,
  fallbackName: string,
  fileCount: number,
  areDiscs = false,
): AudiobookDetails {
  const { tone } = first;
  const isFromLibation = Object.keys(tone).length > 0;
  const series = cut(tone.series, bookLimits.seriesName);
  const subtitle = cut(tone.subtitle?.normalize("NFC"), bookLimits.subtitle);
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
      withoutSubtitle(withoutUnabridged(tagged ?? ""), subtitle) ||
      withoutUnabridged(withoutAudibleId(fallbackName)) ||
      fallbackName,
    subtitle: subtitle ?? null,
    authors: withoutIntroducers(authorsOf(first.artists, isFromLibation)),
    narrators: first.narrators,
    publishedYear: first.year,
    description: first.description,
    categories: first.genres,
    language: languageCode(tone.language),
    // Audible numbers some books by their ISBN-10.
    isbn13: normalizeIsbn(tone.asin ?? ""),
    series: series ? { name: series, position: positionOf(tone.part) } : null,
  };
}
