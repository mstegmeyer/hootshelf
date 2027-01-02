/** The colour tokens of apps/web/src/styles.css, light and dark. */
export type Colors = {
  /** White whatever the appearance, as on a cover or over the camera. */
  white: string;
  /** Pages that cover the tabs, such as the settings, with `surface` cards. */
  ground: string;
  /** Every other page and the sheets, with `raised` cards. */
  surface: string;
  raised: string;
  ink: string;
  inkNav: string;
  inkMuted: string;
  border: string;
  /** The edge of what can be used: a field, a button, a pill. */
  control: string;
  accent: string;
  accentHover: string;
  accentTint: string;
  lent: string;
  lentTint: string;
  /** The grip of a bar that can be dragged, and what waits to be seen. */
  amber: string;
  onAmber: string;
  danger: string;
  dangerTint: string;
  /** Text and marks on an accent or danger fill. */
  onAccent: string;
  /** Text and marks on an ink fill, such as the snackbar. */
  onInk: string;
  /** Quieter text on an ink fill, such as a pressed pill's count. */
  onInkMuted: string;
  /** A quiet badge or avatar background. */
  chip: string;
  /** The room without a book, which else has its cover's colour: `roomOf`. */
  pine: string;
  /** The two kinds in a chart, apart for colour-blind readers too. */
  chartRead: string;
  chartHeard: string;
  /** The board under the books on a shelf, lit and in the shade. */
  plank: string;
  plankShade: string;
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
  ground: "#eef2ec",
  surface: "#ffffff",
  raised: "#f1f5ef",
  ink: "#14201b",
  inkNav: "#14201b",
  inkMuted: "#4b5952",
  border: "#dde5dc",
  control: "#7d8981",
  accent: "#1a6a4f",
  accentHover: "#13523d",
  accentTint: "#dcefe5",
  lent: "#7a4700",
  lentTint: "#fdebcb",
  amber: "#f4a93b",
  onAmber: "#3a2500",
  danger: "#ae352c",
  dangerTint: "#fbe3df",
  onAccent: "#ffffff",
  onInk: "#ffffff",
  onInkMuted: "#a9b7af",
  chip: "#e6ece4",
  pine: "#0f3529",
  chartRead: "#0d8159",
  chartHeard: "#5b57b8",
  plank: "#d9c6a5",
  plankShade: "#c3ab84",
  segmentTrack: "#e6ece4",
  segmentSelected: "#ffffff",
  onSegmentSelected: "#14201b",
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
  ground: "#0b1310",
  surface: "#121c18",
  raised: "#1a2621",
  ink: "#eaf1ec",
  inkNav: "#eaf1ec",
  inkMuted: "#a9b7af",
  border: "#26342e",
  control: "#76857d",
  accent: "#6fd0aa",
  accentHover: "#92e0c2",
  accentTint: "#17382c",
  lent: "#f6c478",
  lentTint: "#3d2c0d",
  danger: "#ff9d90",
  dangerTint: "#431c18",
  onAccent: "#06231a",
  onInk: "#121c18",
  onInkMuted: "#4b5952",
  chip: "#22312b",
  chartRead: "#2fa278",
  chartHeard: "#8a86e0",
  plank: "#4a3d2b",
  plankShade: "#36301f",
  // Darker than the chip, so the chosen segment reads at 3 to 1 on it (WCAG
  // 1.4.11); its label turns white, as the ink would fall short of 4.5 to 1.
  segmentTrack: "#1a2621",
  segmentSelected: "#6d756b",
  onSegmentSelected: "#ffffff",
};

/**
 * The colour of the chosen day in a calendar of iOS, which writes it in white
 * and takes no other text colour: the accent, where that is dark enough.
 */
export const calendarTint = (isDark: boolean) =>
  isDark ? darkColors.chartRead : lightColors.accent;

/** How round things are. */
export const corners = {
  card: process.env.EXPO_OS === "android" ? 24 : 20,
  /** A field or a segmented control. */
  control: 12,
  /**
   * Half of the highest button with one line. A lower one is round too, and one
   * whose label wraps keeps its words clear of the corners.
   */
  button: 27,
  /** The upper corners of a sheet that the app draws itself. */
  sheet: 26,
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
