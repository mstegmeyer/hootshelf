/**
 * The widths, in points, at which screens change shape. They apply to the
 * space a screen has (`usePaneWidth`), not to the device: an iPad's narrow
 * window and a folded phone get the phone's layout.
 */

/** From this width a tab shows its list and the chosen book side by side. */
export const twoPaneMinWidth = 660;

/** From this width a book's page puts its sections in two columns. */
export const twoColumnMinWidth = 720;

/** The widest a single column of text and controls gets. */
export const readableWidth = 640;

/** Keeps a single column readable and centres it in wider space. */
export const readableColumn = {
  width: "100%",
  maxWidth: readableWidth,
  alignSelf: "center",
} as const;

/** The width of the list beside a book. */
export function listPaneWidth(windowWidth: number): number {
  return Math.round(Math.min(Math.max(windowWidth * 0.4, 320), 440));
}

const phoneCoverWidth = 112;

/** Three covers in a row on a phone, more where covers of that size fit. */
export function coverColumns(
  width: number,
  margin: number,
  gap: number,
): number {
  const fitting = Math.floor(
    (width - 2 * margin + gap) / (phoneCoverWidth + gap),
  );
  return Math.max(3, fitting);
}
