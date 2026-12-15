import { useEffect, useState } from "react";
import { AppState } from "react-native";
import {
  type ReaderSettings,
  readerSettings,
} from "../../data/reader-settings.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { deviceAppearance } from "../reader/reader-support";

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

// The device's last answer, so that each new reader screen and sheet starts
// from it instead of flashing light while it asks again.
let lastAppearance: "light" | "dark" = "light";

/** The settings, the theme they resolve to ("auto" follows the device) and its palette. */
export function useReaderLook(): {
  settings: ReaderSettings;
  theme: "light" | "sepia" | "dark";
  palette: Palette;
} {
  const settings = useLocalData(readerSettings);
  const [device, setDevice] = useState(lastAppearance);
  const follows = settings.theme === "auto";

  useEffect(() => {
    if (!follows) return;
    let current = true;
    const ask = () => {
      deviceAppearance()
        .then((appearance) => {
          lastAppearance = appearance;
          if (current) setDevice(appearance);
        })
        .catch(() => {});
    };
    ask();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") ask();
    });
    // Android's quick settings switch dark mode without the app leaving the
    // front; it only loses focus ("focus" never fires on iOS).
    const focus = AppState.addEventListener("focus", ask);
    return () => {
      current = false;
      subscription.remove();
      focus.remove();
    };
  }, [follows]);

  const theme = settings.theme === "auto" ? device : settings.theme;
  return { settings, theme, palette: palettes[theme] };
}
