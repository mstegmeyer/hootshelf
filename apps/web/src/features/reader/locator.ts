import {
  type Chapter,
  mapContents,
  normalizeHref,
  type PositionMark,
  type TocLink,
  totalAt,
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
 * Where a page starts and ends in the book, by the text before it as
 * `totalAt` counts; `share` is the start within its file. A file without text
 * goes by the screen.
 */
export function bookRangeOf(
  files: readonly PositionMark[],
  href: string,
  shown: { text: string; from: number; to: number } | null,
  screen: { progression: number; size: number },
): { start: number; end: number; share: number; progression: number } {
  const progression = clamp01(screen.progression);
  const length = shown?.text.length;
  const [share, reach] =
    shown && length
      ? [shown.from / length, shown.to / length]
      : [progression, progression + clamp01(screen.size)];
  const start = totalAt(files, href, share) ?? 0;
  return {
    start,
    end: Math.max(start, totalAt(files, href, reach) ?? 0),
    share,
    progression,
  };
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
  files: readonly PositionMark[],
): Chapter[] {
  if (!toc?.length) return [];
  const marks = files.map(({ href, fraction }) => ({
    href: normalizeHref(href),
    fraction,
  }));
  const normalizedLinks = (links: TocLink[]): TocLink[] =>
    links.map((link) => ({
      ...link,
      href: link.href.replace(/^\/+/, ""),
      ...(link.children ? { children: normalizedLinks(link.children) } : {}),
    }));
  return mapContents(normalizedLinks(toTocLinks(toc)), marks);
}
