export type Moves<P> = {
  last: P | null;
  backTo: P | null;
  /** A jump the reader was asked for and whose arrival has not come yet. */
  pending: { remember: boolean; until: number } | null;
  /** Until then every event is the text relaying out, not a page turn. */
  reflowUntil: number;
};

const arrivalWithin = 1000;

export function startMoves<P>(): Moves<P> {
  return { last: null, backTo: null, pending: null, reflowUntil: 0 };
}

/**
 * Before the reader goes somewhere itself; `remember` is false for "Back to
 * page" itself. Nothing changes for the person until the jump arrives: a jump
 * to the place already shown never does.
 */
export function jumped<P>(
  moves: Moves<P>,
  remember: boolean,
  now: number,
): Moves<P> {
  return { ...moves, pending: { remember, until: now + arrivalWithin } };
}

/** The text is about to relay out: events for the next moment are not page turns. */
export function reflowed<P>(moves: Moves<P>, now: number): Moves<P> {
  return { ...moves, reflowUntil: now + arrivalWithin };
}

const farScreens = 3;
const tolerance = 1e-6;

/**
 * The reader goes to the same place a second time before the first arrival
 * counts: the jump is still under way, and no event of it is a page turn.
 */
export function stillJumping<P>(moves: Moves<P>, now: number): Moves<P> {
  const until = now + arrivalWithin;
  return {
    ...moves,
    pending: moves.pending && { ...moves.pending, until },
    reflowUntil: until,
  };
}

export type Range = { start: number; end: number };
/** The last two distinct screens the engine reported, oldest first. */
export type Ranges = { older: Range | null; newer: Range | null };

export const noRanges: Ranges = { older: null, newer: null };

/** Remembers a reported screen; a repeat of the newest one changes nothing. */
export function keepRange(ranges: Ranges, range: Range): Ranges {
  const { newer } = ranges;
  if (newer && newer.start === range.start && newer.end === range.end) {
    return ranges;
  }
  return { older: newer, newer: range };
}

/**
 * Whether a move to `fraction` is further than a page turn. A turn goes to the
 * adjoining screen. The engines report the screen before the move (iOS, PDF)
 * or after it (Android), so the newest range is the screen reached when it
 * holds `fraction`, and else the screen left. With both known, the gap between
 * them decides; with only the screen left known, a move beyond three of its
 * spans is far. Nothing known, or a zero span, counts as a turn.
 */
export function farMove(fraction: number, { older, newer }: Ranges): boolean {
  if (!newer) return false;
  // The next screen starts a hair inside this one's end, so the last tenth
  // of a screen does not count as held.
  const edge = Math.max(tolerance, 0.1 * (newer.end - newer.start));
  const holds =
    fraction >= newer.start - tolerance && fraction < newer.end - edge;
  if (holds) {
    if (!older) return false;
    const spans = [older.end - older.start, newer.end - newer.start];
    if (Math.min(...spans) <= 0) return false;
    const gap = Math.max(
      0,
      Math.max(older.start, newer.start) - Math.min(older.end, newer.end),
    );
    return gap > Math.max(...spans) + tolerance;
  }
  const span = newer.end - newer.start;
  if (span <= 0) return false;
  const distance = Math.max(newer.start - fraction, fraction - newer.end, 0);
  return distance > farScreens * span;
}

/**
 * A location event: whether to save it and whether it was the person turning
 * a page. `far` (see `farMove`) makes an unannounced move a jump with a way
 * back: Readium reports a followed link only as a location. On the page the
 * way back would lead to, there is none, however reading got there.
 */
export function moved<P>(
  moves: Moves<P>,
  place: P,
  now: number,
  far = false,
  samePage: (a: P, b: P) => boolean = Object.is,
): { moves: Moves<P>; save: boolean; turned: boolean } {
  const result = arrived(moves, place, now, far);
  const { backTo } = result.moves;
  if (backTo === null || !samePage(backTo, place)) return result;
  return { ...result, moves: { ...result.moves, backTo: null } };
}

function arrived<P>(
  moves: Moves<P>,
  place: P,
  now: number,
  far: boolean,
): { moves: Moves<P>; save: boolean; turned: boolean } {
  if (moves.last === null) {
    return {
      moves: { ...moves, last: place },
      save: false,
      turned: false,
    };
  }
  const { pending } = moves;
  if (pending && now <= pending.until) {
    return {
      moves: {
        last: place,
        backTo: pending.remember ? (moves.backTo ?? moves.last) : null,
        pending: null,
        reflowUntil: moves.reflowUntil,
      },
      save: true,
      turned: false,
    };
  }
  if (now <= moves.reflowUntil) {
    return {
      moves: { ...moves, last: place },
      save: true,
      turned: false,
    };
  }
  if (far) {
    return {
      moves: {
        last: place,
        backTo: moves.backTo ?? moves.last,
        pending: null,
        reflowUntil: 0,
      },
      save: true,
      turned: false,
    };
  }
  return {
    moves: { last: place, backTo: null, pending: null, reflowUntil: 0 },
    save: true,
    turned: true,
  };
}
