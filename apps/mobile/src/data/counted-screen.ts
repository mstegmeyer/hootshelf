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
