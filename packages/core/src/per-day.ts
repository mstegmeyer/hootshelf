/**
 * How a daily average is shown in a Statistics tile. "none" when nothing was
 * read (no note at all), "underOne" when the total is above zero but the
 * average rounds to zero (a rounded 0 reads like a mistake), otherwise
 * "value". `perDay` and `unit` are in the same measure: pages (unit 1) or
 * milliseconds with a minute as the unit (60 000).
 */
export type PerDayDisplay = "none" | "underOne" | "value";

export function perDayDisplay(
  total: number,
  perDay: number,
  unit: number,
): PerDayDisplay {
  if (total <= 0) return "none";
  return perDay < unit ? "underOne" : "value";
}
