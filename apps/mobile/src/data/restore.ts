/**
 * Whether the book is opened again, at a locator of its own, to get to the
 * place: the saved locator is not one of this file (KOReader's, or the file was
 * replaced). A go-to on the open book does not do: Readium Kotlin reports no
 * more locations after an unknown initial href, and Readium Swift loses a
 * go-to within the file it is still laying out, which leaves page 1.
 */
export function reopensAtPlace(
  target: "locator" | number,
  alreadyReopened: boolean,
): boolean {
  return target !== "locator" && !alreadyReopened;
}

type Reported = { href: string; locations?: { progression?: number } };

/** An opening at a place whose arrival may still come. */
export type Opening = { at: Reported; startShown: boolean };

// Readium Swift scrolls to the start of the screen holding the place, and
// counts a place within a pixel of the next screen to that one.
const onePixel = 1e-4;

/**
 * What a location report says about an opening at a place. Readium Swift may
 * report the start of the file before it has scrolled there, and on the file's
 * first screen that start is also where it arrives, with nothing further to
 * report. So the start is shown like any first location, and an arrival that
 * follows `replacesStart`: it is a first location again, not a page turn.
 */
export function openingReport(
  opening: Opening | null,
  reported: Reported,
): { opening: Opening | null; replacesStart: boolean } {
  const done = { opening: null, replacesStart: false };
  const at = opening?.at.locations?.progression ?? 0;
  const progression = reported.locations?.progression;
  if (!opening || reported.href !== opening.at.href) return done;
  if (progression === undefined) return done;
  if (!opening.startShown) {
    return progression === 0 && at > 0
      ? { opening: { ...opening, startShown: true }, replacesStart: false }
      : done;
  }
  return { opening: null, replacesStart: progression <= at + onePixel };
}
