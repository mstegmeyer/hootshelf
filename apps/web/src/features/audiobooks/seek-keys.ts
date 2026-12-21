const arrowMs = 10_000;
const pageMs = 60_000;

/** The span a seek slider covers, in milliseconds on the book's line. */
export type SeekRange = { start: number; end: number };

/**
 * The time a key press moves a seek slider to from `time`, or `null` for a key
 * the slider does not take. Moves stop at both ends of the range.
 */
export function seekKeyTarget(
  key: string,
  time: number,
  range: SeekRange,
): number | null {
  const moved = (delta: number) =>
    Math.min(Math.max(time + delta, range.start), range.end);
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return moved(-arrowMs);
    case "ArrowRight":
    case "ArrowUp":
      return moved(arrowMs);
    case "PageDown":
      return moved(-pageMs);
    case "PageUp":
      return moved(pageMs);
    case "Home":
      return range.start;
    case "End":
      return range.end;
    default:
      return null;
  }
}
