export type Moves<P> = {
  last: P | null;
  backTo: P | null;
  /** A jump the reader was asked for and whose arrival has not come yet. */
  pending: { remember: boolean; until: number } | null;
};

const arrivalWithin = 1000;

export function startMoves<P>(): Moves<P> {
  return { last: null, backTo: null, pending: null };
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

/** A location event: whether to save it and whether it was the person turning a page. */
export function moved<P>(
  moves: Moves<P>,
  place: P,
  now: number,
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
      },
      save: true,
      turned: false,
    };
  }
  return {
    moves: { last: place, backTo: null, pending: null },
    save: true,
    turned: true,
  };
}
