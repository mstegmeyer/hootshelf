/**
 * Readium Kotlin stops reporting locations when it is opened at a locator whose
 * file the book does not have (a replaced EPUB with other file names), even after
 * a later go-to. So on Android such an opening is redone once with a locator
 * that exists; iOS goes to the place after the book is ready.
 */
export function reopensAtPlace(
  os: string | undefined,
  target: "locator" | number,
  alreadyReopened: boolean,
): boolean {
  return os === "android" && target !== "locator" && !alreadyReopened;
}
