import {
  type Chapter,
  mapContents,
  normalizeHref,
  type PositionMark,
  type TocLink,
} from "@hootshelf/core";

export { normalizeHref };

/**
 * A Readium locator as exchanged with the phone apps (without `text`, matching
 * `withoutText` in `apps/mobile/src/features/reader/engine.tsx`).
 */
export type ReadiumLocator = {
  href: string;
  type: string;
  title?: string;
  locations?: {
    progression?: number;
    totalProgression?: number;
    position?: number;
  };
};

export type FoliateTocItem = {
  label?: string;
  href?: string;
  subitems?: FoliateTocItem[] | null;
};

export type StartLocation =
  | { kind: "section"; index: number; progression: number }
  | { kind: "href"; href: string }
  | { kind: "fraction"; fraction: number }
  | { kind: "start" };

const clamp01 = (value: number) =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

export function parseReadiumLocator(json: string): ReadiumLocator | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.href !== "string" || obj.href === "") return null;
  const type =
    typeof obj.type === "string" && obj.type !== ""
      ? obj.type
      : "application/xhtml+xml";
  const title = typeof obj.title === "string" ? obj.title : undefined;
  let locations: ReadiumLocator["locations"];
  if (
    typeof obj.locations === "object" &&
    obj.locations !== null &&
    !Array.isArray(obj.locations)
  ) {
    const loc = obj.locations as Record<string, unknown>;
    locations = {
      ...(typeof loc.progression === "number" &&
        Number.isFinite(loc.progression) && {
          progression: clamp01(loc.progression),
        }),
      ...(typeof loc.totalProgression === "number" &&
        Number.isFinite(loc.totalProgression) && {
          totalProgression: clamp01(loc.totalProgression),
        }),
      ...(typeof loc.position === "number" &&
        Number.isFinite(loc.position) && { position: loc.position }),
    };
  }
  return {
    href: obj.href,
    type,
    ...(title !== undefined && { title }),
    ...(locations !== undefined && { locations }),
  };
}

/** Builds the Readium locator JSON string saved to `PUT /reading/positions/{fileId}`. */
export function buildReadiumLocator(place: {
  href: string;
  title?: string | null;
  progression: number;
  totalProgression: number;
}): string {
  const locator: ReadiumLocator = {
    href: place.href.replace(/^\/+/, ""),
    type: "application/xhtml+xml",
    ...(place.title ? { title: place.title } : {}),
    locations: {
      progression: clamp01(place.progression),
      totalProgression: clamp01(place.totalProgression),
    },
  };
  return JSON.stringify(locator);
}

/**
 * Turns a saved position (Readium locator + fraction) into where foliate-js
 * should open, matching the saved section by href when present or falling back
 * to the total fraction.
 */
export function resolveStartLocation(
  saved: { locator: string; fraction: number } | null,
  fallbackFraction: number | null,
  sectionHrefs: readonly string[],
): StartLocation {
  if (saved) {
    const parsed = parseReadiumLocator(saved.locator);
    if (parsed) {
      const targetFile = normalizeHref(parsed.href);
      const index = sectionHrefs.findIndex(
        (href) => normalizeHref(href) === targetFile,
      );
      if (index !== -1) {
        if (parsed.locations?.progression !== undefined) {
          return {
            kind: "section",
            index,
            progression: parsed.locations.progression,
          };
        }
        if (parsed.href.includes("#")) {
          return { kind: "href", href: parsed.href.replace(/^\/+/, "") };
        }
        return { kind: "section", index, progression: 0 };
      }
      const total = parsed.locations?.totalProgression ?? saved.fraction;
      if (total > 0) return { kind: "fraction", fraction: clamp01(total) };
    }
    if (saved.fraction > 0) {
      return { kind: "fraction", fraction: clamp01(saved.fraction) };
    }
  }
  if (fallbackFraction !== null && fallbackFraction > 0) {
    return { kind: "fraction", fraction: clamp01(fallbackFraction) };
  }
  return { kind: "start" };
}

/**
 * Computes the visible start and end fraction of the whole book from
 * `foliate-paginator`'s section index, in-section start fraction, and visible
 * fraction of the section.
 */
export function bookRangeOf(
  sectionFractions: readonly number[],
  index: number,
  sectionFraction: number,
  visibleFraction: number,
): { start: number; end: number; progression: number } {
  const progression = clamp01(sectionFraction);
  const secStart = sectionFractions[index] ?? 0;
  const secEnd = sectionFractions[index + 1] ?? 1;
  const span = Math.max(0, secEnd - secStart);
  const start = clamp01(secStart + progression * span);
  const end = clamp01(
    secStart + (progression + clamp01(visibleFraction)) * span,
  );
  return { start, end: Math.max(start, end), progression };
}

function toTocLinks(items: readonly FoliateTocItem[]): TocLink[] {
  return items.map((item) => ({
    href: item.href ?? "",
    title: item.label,
    ...(item.subitems?.length ? { children: toTocLinks(item.subitems) } : {}),
  }));
}

/** Where foliate-js's contents entry is among the chapters, null for none or one without a title. */
export function chapterIndexOf(
  chapters: readonly Chapter[],
  entry: FoliateTocItem | null | undefined,
): number | null {
  const href = entry?.href?.replace(/^\/+/, "") ?? "";
  const title = entry?.label?.trim();
  const index = chapters.findIndex(
    (chapter) => chapter.href === href && chapter.title === title,
  );
  return index === -1 ? null : index;
}

/** Maps foliate-js's table of contents and spine sections into shared `Chapter[]`. */
export function flattenToc(
  toc: readonly FoliateTocItem[] | null | undefined,
  sectionHrefs: readonly string[],
  sectionFractions: readonly number[],
): Chapter[] {
  if (!toc?.length) return [];
  const marks: PositionMark[] = sectionHrefs.map((href, index) => ({
    href: normalizeHref(href),
    fraction: sectionFractions[index] ?? 0,
  }));
  const normalizedLinks = (links: TocLink[]): TocLink[] =>
    links.map((link) => ({
      ...link,
      href: link.href.replace(/^\/+/, ""),
      ...(link.children ? { children: normalizedLinks(link.children) } : {}),
    }));
  return mapContents(normalizedLinks(toTocLinks(toc)), marks);
}
