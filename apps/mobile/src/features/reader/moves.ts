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

/**
 * A location event: whether to save it and whether it was the person turning
 * a page. `distance` is how far the place is from the previous one's start and
 * `span` what one screen shows (both as fractions of the book): an unannounced
 * move beyond three screens, such as a link, is a jump with a way back. Without
 * a known span nothing counts as far.
 */
export function moved<P>(
  moves: Moves<P>,
  place: P,
  now: number,
  distance: number | null = null,
  span: number | null = null,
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
  if (distance !== null && span && distance > farScreens * span) {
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
