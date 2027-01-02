/** How many cloth colours there are for books without a cover. */
export const coverColorCount = 16;

/**
 * Which of `size` cloth colours a seed gets, so a book or a person keeps the
 * same colour on every screen. The colours themselves belong to each app.
 */
export function coverColorIndex(seed: string, size: number): number {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % size;
}
