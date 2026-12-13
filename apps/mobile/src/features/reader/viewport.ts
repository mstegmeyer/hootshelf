/** What the patched wrapper reports on Android for the screen shown. */
export type Viewport = {
  /** Total progression (0–1) of the screen's first point. */
  start: number;
  /** Progression (0–1) of the screen's first point in its file. */
  progression: number;
  /** The share of the file one screen shows. */
  span: number;
  /** Total progressions where the file starts and where the next one starts (1 after the last). */
  resourceStart: number;
  resourceEnd: number;
};

/**
 * Readium's Kotlin navigator reports no visible range and its progressions
 * are rounded, so a file's last screen is recognised by how close its reach
 * comes to the file's end, not by arithmetic that would stop just short of 1.
 */
export function visibleRangeOf({
  start,
  progression,
  span,
  resourceStart,
  resourceEnd,
}: Viewport): { start: number; end: number } {
  const reach = progression + span;
  const end =
    reach >= 1 - span / 2
      ? resourceEnd
      : resourceStart + reach * (resourceEnd - resourceStart);
  return { start, end: Math.max(start, end) };
}
