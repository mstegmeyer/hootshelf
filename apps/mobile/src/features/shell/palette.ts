import { colors } from "../../theme.ts";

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

export const palettes: Record<"light" | "sepia" | "dark", Palette> = {
  light: {
    page: colors.ground,
    ink: colors.ink,
    muted: colors.inkMuted,
    accent: colors.accent,
    tint: colors.accentTint,
    sheet: colors.surface,
    glass: "rgba(255,255,255,0.94)",
    glassTint: "rgba(252,252,250,0.8)",
    line: colors.border,
    track: "#d9dcd5",
    statusBar: "dark",
  },
  sepia: {
    page: "#f4ecd8",
    ink: "#5f4b32",
    muted: "#8b7456",
    accent: colors.accent,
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
