/** The colour tokens of apps/web/src/styles.css, light and dark. */
export type Colors = {
  /** White whatever the appearance, as on a cover or over the camera. */
  white: string;
  ground: string;
  surface: string;
  sidebar: string;
  sidebarLine: string;
  ink: string;
  inkNav: string;
  inkMuted: string;
  border: string;
  control: string;
  accent: string;
  accentHover: string;
  accentTint: string;
  accentTintLight: string;
  lent: string;
  lentTint: string;
  /** The grip of a bar that can be dragged. */
  amber: string;
  danger: string;
  /** Text and marks on an accent or danger fill. */
  onAccent: string;
  /** Text and marks on an ink fill, such as the snackbar. */
  onInk: string;
  /** Quieter text on an ink fill, such as a pressed pill's count. */
  onInkMuted: string;
  /** A quiet badge or avatar background. */
  chip: string;
  /** The segmented control's track behind its segments. */
  segmentTrack: string;
  /** The chosen segment's fill. */
  segmentSelected: string;
  /** Text and marks on the chosen segment's fill. */
  onSegmentSelected: string;
  /** The black behind the scanners and the camera's empty frame. */
  scanner: string;
  /** Light text and marks on a dark surface, such as the scanner's hint. */
  onDarkMuted: string;
  /** The scanner's guide line and its lit torch. */
  scanHighlight: string;
  /** The drop shadow under floating surfaces. */
  shadow: string;
};

export const lightColors: Colors = {
  white: "#ffffff",
  ground: "#fbfbf9",
  surface: "#ffffff",
  sidebar: "#f2f3ef",
  sidebarLine: "#d5d9d2",
  ink: "#1b1e1c",
  inkNav: "#3c423e",
  inkMuted: "#5a615c",
  border: "#e2e4de",
  control: "#8a908b",
  accent: "#1f6b52",
  accentHover: "#174f3d",
  accentTint: "#dde9e2",
  accentTintLight: "#e1eee7",
  lent: "#8a4b08",
  lentTint: "#fbebd3",
  amber: "#f4a93b",
  danger: "#9b2c2c",
  onAccent: "#ffffff",
  onInk: "#ffffff",
  onInkMuted: "#d5d9d4",
  chip: "#e6e9e3",
  segmentTrack: "#eceee9",
  segmentSelected: "#ffffff",
  onSegmentSelected: "#1b1e1c",
  scanner: "#0e1110",
  onDarkMuted: "#d5d9d4",
  scanHighlight: "#7fd1ae",
  shadow: "#000000",
};

/**
 * The web's dark set: the light hues with the lightness turned around. Text
 * on the accent, danger and ink fills turns dark with them.
 */
export const darkColors: Colors = {
  ...lightColors,
  ground: "#121413",
  surface: "#1b1e1c",
  sidebar: "#181b19",
  sidebarLine: "#2e3430",
  ink: "#ecefec",
  inkNav: "#cfd5d0",
  inkMuted: "#a3aba5",
  border: "#2b302d",
  control: "#7d847f",
  accent: "#5fbf9b",
  accentHover: "#86d4b6",
  accentTint: "#1f3a30",
  accentTintLight: "#213d33",
  lent: "#f0b46a",
  lentTint: "#3a2a12",
  danger: "#f08080",
  onAccent: "#0b1f17",
  onInk: "#121413",
  onInkMuted: "#4f5651",
  chip: "#2a2f2c",
  segmentTrack: "#232724",
  // Lighter than the track, so the chosen segment reads at 3 to 1 (WCAG 1.4.11);
  // its label turns white, as the ink would fall short of 4.5 to 1 on that fill.
  segmentSelected: "#6d756b",
  onSegmentSelected: "#ffffff",
};

/**
 * Colours of the cloths drawn for books without a cover image, as on the web.
 * A book's colour is picked from them by its id.
 */
export const coverCloths = [
  "#6e2f2a",
  "#8a5a1f",
  "#2e4a62",
  "#3f5e6b",
  "#2f4a3e",
  "#7b6a4a",
  "#5b3a5e",
  "#262626",
  "#a0522d",
  "#36514a",
  "#6b5b4b",
  "#9a6b1f",
  "#7a4458",
  "#1f4a5c",
  "#4a4a4a",
  "#6a4a2e",
];

/**
 * Interface text uses the system font, which is React Native's default.
 * Titles use Literata, embedded by the expo-font plugin in app.config.ts and
 * named here by its PostScript name, which the plugin's Android family name
 * repeats.
 */
export const fonts = {
  title: "Literata-SemiBold",
  /** A book's own words. Android names an asset font by its file. */
  passage:
    process.env.EXPO_OS === "android"
      ? "Literata_400Regular"
      : "Literata-Regular",
};
