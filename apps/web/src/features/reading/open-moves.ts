/** The moves of a book that are on their way or can still be undone. */
type OpenMoves = {
  bookId: string;
  /** Sends them for good, and resolves once they are answered. */
  keep(): Promise<unknown>;
};

const open = new Set<OpenMoves>();

/** Lists moves for `keepMoves`, until the function it returns is called. */
export function listMoves(moves: OpenMoves) {
  open.add(moves);
  return () => {
    open.delete(moves);
  };
}

/**
 * Waits for the moves of a book, which cannot be undone any more, for whoever
 * is about to change its status: a place that came later would be refused, or
 * logged onto the next read-through.
 */
export async function keepMoves(bookId: string) {
  const moves = [...open].filter((listed) => listed.bookId === bookId);
  await Promise.all(moves.map((listed) => listed.keep()));
}
