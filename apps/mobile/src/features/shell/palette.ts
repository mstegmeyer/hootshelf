import { type Colors, darkColors, lightColors } from "../../theme.ts";

export type Palette = {
  page: string;
  ink: string;
  muted: string;
  accent: string;
  tint: string;
  sheet: string;
  glass: string;
  glassTint?: string;
  line: string;
  track: string;
  statusBar: "dark" | "light";
};

/** The reader's themes: a book looks the same whatever the app's colours are. */
export const palettes: Record<"light" | "sepia" | "dark", Palette> = {
  light: {
    page: "#fbfbf9",
    ink: "#1b1e1c",
    muted: "#5a615c",
    accent: "#1f6b52",
    tint: "#dde9e2",
    sheet: "#ffffff",
    glass: "rgba(255,255,255,0.94)",
    glassTint: "rgba(252,252,250,0.8)",
    line: "#e2e4de",
    track: "#d9dcd5",
    statusBar: "dark",
  },
  sepia: {
    page: "#f4ecd8",
    ink: "#5f4b32",
    muted: "#8b7456",
    accent: "#1f6b52",
    tint: "#e6dbbf",
    sheet: "#f8f2e4",
    glass: "rgba(248,242,228,0.94)",
    glassTint: "rgba(244,236,216,0.8)",
    line: "#e0d4b8",
    track: "#ddd0b2",
    statusBar: "dark",
  },
  dark: {
    page: "#1b1e1c",
    ink: "#e8e9e4",
    muted: "#a2a8a3",
    accent: "#7cc3a5",
    tint: "#2e4a3e",
    sheet: "#242826",
    glass: "rgba(40,44,42,0.94)",
    glassTint: "rgba(36,40,38,0.8)",
    line: "#3a3f3c",
    track: "#4a504c",
    statusBar: "light",
  },
};

export type SegmentColors = Pick<
  Colors,
  | "segmentTrack"
  | "segmentSelected"
  | "onSegmentSelected"
  | "inkNav"
  | "control"
>;

/** The segments in the reader's sheets; sepia has the light ones. */
export const readerSegments: Record<"light" | "dark", SegmentColors> = {
  light: {
    segmentTrack: "#eceee9",
    segmentSelected: "#ffffff",
    onSegmentSelected: "#1b1e1c",
    inkNav: "#3c423e",
    control: "#8a908b",
  },
  dark: {
    segmentTrack: "#232724",
    segmentSelected: "#6d756b",
    onSegmentSelected: "#ffffff",
    inkNav: "#cfd5d0",
    control: "#7d847f",
  },
};

/**
 * The same controls (sliders, segments) outside the reader, as in the audio
 * player, in the app's light and dark appearance. Pick one with `useThemed`.
 */
export const appPalettes: Record<"light" | "dark", Palette> = {
  light: {
    page: lightColors.ground,
    ink: lightColors.ink,
    muted: lightColors.inkMuted,
    accent: lightColors.accent,
    tint: lightColors.accentTint,
    sheet: lightColors.surface,
    glass: "rgba(255,255,255,0.94)",
    glassTint: "rgba(238,242,236,0.8)",
    line: lightColors.border,
    track: "#d9dcd5",
    statusBar: "dark",
  },
  dark: {
    page: darkColors.ground,
    ink: darkColors.ink,
    muted: darkColors.inkMuted,
    accent: darkColors.accent,
    tint: darkColors.accentTint,
    sheet: darkColors.surface,
    glass: "rgba(18,28,24,0.94)",
    glassTint: "rgba(11,19,16,0.8)",
    line: darkColors.border,
    track: "#454c47",
    statusBar: "light",
  },
};
