/** How far the footer stands above the screen's bottom edge. */
export const footerBottom = (
  bottomInset: number,
  os: string | undefined = process.env.EXPO_OS,
) =>
  // The bar of Android's three-button navigation is solid, so the footer
  // stands above it; the iPhone's footer may sit in the home indicator's margin.
  os === "android"
    ? Math.max(bottomInset + 6, 12)
    : Math.max(bottomInset - 6, 12);

/** How far from a side edge the reader's controls stand: never under a side inset. */
export const sideMargin = (margin: number, sideInset: number) =>
  Math.max(margin, sideInset);
