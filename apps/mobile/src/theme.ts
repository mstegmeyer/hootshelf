/** The colour tokens of apps/web/src/styles.css. */
export const colors = {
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
  danger: "#9b2c2c",
  /** A quiet badge or avatar background on light surfaces. */
  chip: "#e6e9e3",
  /** The segmented control's track behind its segments. */
  segmentTrack: "#eceee9",
  /** The black behind the scanners and the camera's empty frame. */
  scanner: "#0e1110",
  /** Light text and marks on a dark surface, such as the scanner's hint. */
  onDarkMuted: "#d5d9d4",
  /** The scanner's guide line and its lit torch. */
  scanHighlight: "#7fd1ae",
  /** The drop shadow under floating surfaces. */
  shadow: "#000000",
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
};
