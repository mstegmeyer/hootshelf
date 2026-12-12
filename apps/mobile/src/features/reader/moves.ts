export type Moves<P> = { last: P | null; backTo: P | null; jumping: boolean };

export function startMoves<P>(): Moves<P> {
  return { last: null, backTo: null, jumping: false };
}

/** Before the reader goes somewhere itself; `remember` is false for "Back to page" itself. */
export function jumped<P>(moves: Moves<P>, remember: boolean): Moves<P> {
  return remember
    ? { ...moves, backTo: moves.backTo ?? moves.last, jumping: true }
    : { ...moves, backTo: null, jumping: true };
}

/** A location event: whether to save it and whether it was the person turning a page. */
export function moved<P>(
  moves: Moves<P>,
  place: P,
): { moves: Moves<P>; save: boolean; turned: boolean } {
  const next = { last: place, jumping: false };
  if (moves.last === null) {
    return {
      moves: { ...moves, ...next },
      save: false,
      turned: false,
    };
  }
  if (moves.jumping) {
    return { moves: { ...moves, ...next }, save: true, turned: false };
  }
  return {
    moves: { ...moves, ...next, backTo: null },
    save: true,
    turned: true,
  };
}
