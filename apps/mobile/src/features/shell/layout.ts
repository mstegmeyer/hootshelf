/**
 * The widths, in points, at which screens change shape. They apply to the
 * space a screen has (`usePaneWidth`), not to the device: an iPad's narrow
 * window and a folded phone get the phone's layout.
 */

/**
 * From this width a tab shows its list and the chosen book side by side. An
 * iPad mini and an unfolded iPhone Duo are narrower when they stand upright:
 * half of them is less than a phone has.
 */
export const twoPaneMinWidth = 800;

/** From this width a book's page puts its sections in two columns. */
export const twoColumnMinWidth = 720;

/**
 * How many pages the e-book reader shows side by side. Readium's stylesheet
 * on Android only sets two columns from a 60 em (960 px) wide page, whatever
 * the preference says; iOS follows the preference from `twoPaneMinWidth`.
 */
export function readerColumns(
  width: number,
  os: string | undefined = process.env.EXPO_OS,
): 1 | 2 {
  const minWidth = os === "android" ? 960 : twoPaneMinWidth;
  return width >= minWidth ? 2 : 1;
}

/** The widest a single column of text and controls gets. */
export const readableWidth = 640;

/** Keeps a single column readable and centres it in wider space. */
export const readableColumn = {
  width: "100%",
  maxWidth: readableWidth,
  alignSelf: "center",
} as const;

/** The margins that pages and sheets have at their sides. */
export const pageMargin = 16;
export const sheetMargin = 20;

/**
 * The space a side needs beside its margin where the system draws over it. The
 * margin counts towards it, so contents end where the system's own bars do.
 */
export function besideMargin(inset: number, margin: number): number {
  return Math.max(0, inset - margin);
}

/** Below the clock, where iPadOS puts a card that has no room above the keyboard. */
const highestCardTop = 42;

/**
 * How much of an iPad's card the keyboard covers. iPadOS centres the card in
 * the space above the keyboard, and one that is taller stands at the top.
 */
export function coveredOfCard(
  card: number,
  keyboard: number,
  window: number,
): number {
  return keyboard > 0
    ? Math.max(0, highestCardTop + card - (window - keyboard))
    : 0;
}

/** How far such a side reaches into a `readableColumn` in a window this wide. */
export function besideColumn(inset: number, windowWidth: number): number {
  return Math.max(0, inset - Math.max(0, windowWidth - readableWidth) / 2);
}

/**
 * The width of the list beside a book. It ends in the middle of the window,
 * where an unfolded phone has its crease, and not in the middle of the space
 * that the system leaves: iOS tells the hinge's angle, but not its place.
 */
export function listPaneWidth(windowWidth: number, leftSpace: number): number {
  return windowWidth / 2 - leftSpace;
}

const phoneCoverWidth = 112;

/** From this font scale, text no longer fits beside a fixed-width column. */
export const largeTextScale = 1.2;

/**
 * Up to this font scale are the ordinary text sizes (1.353 on iOS, 1.3 on
 * Android), beyond it those from the accessibility settings.
 */
export const ordinaryTextScale = 1.4;

/**
 * Three covers in a row on a phone, more where covers of that size fit. At
 * large text covers are asked for half again the width, so a phone gets two
 * and the titles under them keep their words whole.
 */
export function coverColumns(
  width: number,
  margin: number,
  gap: number,
  fontScale = 1,
): number {
  const large = fontScale > largeTextScale;
  const cover = large ? phoneCoverWidth * 1.5 : phoneCoverWidth;
  const fitting = Math.floor((width - 2 * margin + gap) / (cover + gap));
  return Math.max(large ? 2 : 3, fitting);
}
