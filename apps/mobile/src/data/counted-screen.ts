// The share of a file's text before a screen, as page numbers are counted. The
// text of a page comes a moment after its place, and a place to jump to has to
// be told as a share of the file's screens. In between, both go by the screen
// whose text is known.

import { normalizeHref } from "@hootshelf/core";
import type { ShownText } from "./reader-marks.ts";

/** Where a screen starts among its file's screens, and which part of the file's text it shows. */
export type CountedScreen = {
  href: string;
  progression: number;
  share: number;
  reach: number;
};

type Screen = { href: string; progression: number };

const within = (share: number) => Math.min(1, Math.max(0, share));

const sameFile = (a: { href: string }, b: { href: string }) =>
  normalizeHref(a.href) === normalizeHref(b.href);

export function countedScreen(shown: ShownText): CountedScreen {
  const { href, progression, from, length, text } = shown;
  if (length === 0) {
    return { href, progression, share: progression, reach: progression };
  }
  return {
    href,
    progression,
    share: from / length,
    reach: (from + text.length) / length,
  };
}

export const isCounted = (last: CountedScreen | null, screen: Screen) =>
  last !== null &&
  sameFile(last, screen) &&
  Math.abs(last.progression - screen.progression) < 1e-6;

/** Which part of the text a screen shows: exactly once it is the one counted `last`. */
export function shareShown(last: CountedScreen | null, screen: Screen) {
  if (!last || !sameFile(last, screen)) {
    return { share: screen.progression, reach: screen.progression };
  }
  const moved = screen.progression - last.progression;
  return {
    share: within(last.share + moved),
    reach: within(last.reach + moved),
  };
}

/** Where to look among the file's screens for the text at `share`. */
export function progressionFor(
  last: CountedScreen | null,
  target: { href: string; share: number },
) {
  if (!last || !sameFile(last, target)) return target.share;
  return within(last.progression + target.share - last.share);
}

export const showsShare = (
  last: CountedScreen | null,
  target: { href: string; share: number },
) =>
  last !== null &&
  sameFile(last, target) &&
  target.share >= last.share &&
  target.share < last.reach;

/** A jump to a place in the text, until its page is shown. */
export type Sought = {
  href: string;
  share: number;
  until: number;
  arrivedAt: number | null;
  corrections: number;
};

/** A large file on a slow phone takes seconds to load. */
const arrivesWithin = 15_000;
/** Later than this after the arrival, another page is one the person turned to. */
const settlesWithin = 1000;

export const seek = (
  { href, share }: { href: string; share: number },
  now: number,
): Sought => ({
  href,
  share,
  until: now + arrivesWithin,
  arrivedAt: null,
  corrections: 2,
});

/** After a location report. */
export function soughtAfter(
  sought: Sought | null,
  screen: { href: string },
  now: number,
): Sought | null {
  if (!sought || !sameFile(sought, screen)) return sought;
  if (sought.arrivedAt === null) {
    return now <= sought.until ? { ...sought, arrivedAt: now } : null;
  }
  return now - sought.arrivedAt <= settlesWithin ? sought : null;
}

/**
 * Once the text of the page shown is known: whether to go on from there, as the
 * page a jump went to by an estimate does not show the text it was for.
 */
export function correction(
  sought: Sought | null,
  last: CountedScreen,
  now: number,
): { sought: Sought | null; again: boolean } {
  if (!sought || !sameFile(sought, last)) return { sought, again: false };
  const { arrivedAt, corrections } = sought;
  const settled = arrivedAt !== null && now - arrivedAt > settlesWithin;
  if (settled || corrections === 0 || showsShare(last, sought)) {
    return { sought: null, again: false };
  }
  return {
    sought: { ...sought, arrivedAt: null, corrections: corrections - 1 },
    again: true,
  };
}
