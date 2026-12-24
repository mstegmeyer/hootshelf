import { type HighlightColour, highlightColours } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { type LocalDb, setting } from "./schema.ts";
import { dataChanged } from "./version.ts";

export type ReaderTheme = "light" | "sepia" | "dark" | "auto";
export type Typeface = "book" | "literata" | "system";
export type LineSpacing = "book" | "wider" | "widest";
export type Margins = "narrow" | "book" | "wide";
export type ReaderSettings = {
  textSize: number;
  theme: ReaderTheme;
  typeface: Typeface;
  lineSpacing: LineSpacing;
  margins: Margins;
  /** The colour chosen last, which the selection menu takes. */
  highlightColour: HighlightColour;
};

export const textSizes = { min: 0.8, max: 2, step: 0.1 } as const;
export const defaultReaderSettings: ReaderSettings = {
  textSize: 1,
  theme: "light",
  typeface: "book",
  lineSpacing: "book",
  margins: "book",
  highlightColour: "yellow",
};

const READER = "reader";
const themes: readonly ReaderTheme[] = ["light", "sepia", "dark", "auto"];
const typefaces: readonly Typeface[] = ["book", "literata", "system"];
export const lineSpacings: readonly LineSpacing[] = ["book", "wider", "widest"];
export const marginOptions: readonly Margins[] = ["narrow", "book", "wide"];

function normalizeTextSize(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultReaderSettings.textSize;
  }
  const rounded = Math.round(value * 10) / 10;
  return Math.min(textSizes.max, Math.max(textSizes.min, rounded));
}

function normalize(stored: Record<string, unknown>): ReaderSettings {
  const { theme, typeface, lineSpacing, margins } = stored;
  return {
    textSize: normalizeTextSize(stored.textSize),
    theme:
      themes.find((known) => known === theme) ?? defaultReaderSettings.theme,
    typeface:
      typefaces.find((known) => known === typeface) ??
      defaultReaderSettings.typeface,
    lineSpacing:
      lineSpacings.find((known) => known === lineSpacing) ??
      defaultReaderSettings.lineSpacing,
    margins:
      marginOptions.find((known) => known === margins) ??
      defaultReaderSettings.margins,
    highlightColour:
      highlightColours.find((known) => known === stored.highlightColour) ??
      defaultReaderSettings.highlightColour,
  };
}

/** This device's reader settings, for all books. */
export function readerSettings(db: LocalDb): ReaderSettings {
  const row = db.select().from(setting).where(eq(setting.key, READER)).get();
  if (!row) return defaultReaderSettings;
  try {
    const stored: unknown = JSON.parse(row.value);
    if (typeof stored !== "object" || stored === null) {
      return defaultReaderSettings;
    }
    return normalize(stored as Record<string, unknown>);
  } catch {
    return defaultReaderSettings;
  }
}

/** Merges a change into the settings and tells subscribers. */
export function saveReaderSettings(
  db: LocalDb,
  change: Partial<ReaderSettings>,
) {
  const value = JSON.stringify(normalize({ ...readerSettings(db), ...change }));
  db.insert(setting)
    .values({ key: READER, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
  dataChanged();
}
