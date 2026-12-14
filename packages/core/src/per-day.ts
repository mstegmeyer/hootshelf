/**
 * Whether a daily average reads as "less than one unit". It rounds to zero
 * while the total is above zero, so the tile shows that instead of a 0 that
 * looks like a mistake. `perDay` and `unit` are in the same measure: pages
 * (unit 1) or milliseconds with a minute as the unit (60 000).
 */
export function isLessThanOne(total: number, perDay: number, unit: number) {
  return total > 0 && perDay < unit;
}
